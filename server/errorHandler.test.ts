import express, { type Express } from 'express'
import request from 'supertest'
import cookieParser from 'cookie-parser'
import wizard from 'hmpo-form-wizard'
import { appWithAllRoutes } from './routes/testutils/appSetup'
import errorHandler from './errorHandler'
import nunjucksSetup from './utils/nunjucksSetup'
import setUpWebSession from './middleware/setUpWebSession'
import { reportException } from './utils/azureAppInsights'

jest.mock('./utils/azureAppInsights', () => ({
  ...jest.requireActual('./utils/azureAppInsights'),
  reportException: jest.fn(),
}))

let app: Express

beforeEach(() => {
  app = appWithAllRoutes({})
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('GET 404', () => {
  it('should render content with stack in dev mode', () => {
    return request(app)
      .get('/unknown')
      .expect(404)
      .expect('Content-Type', /html/)
      .expect(res => {
        expect(res.text).toContain('Page not found')
        expect(res.text).toContain('If you typed the web address, check it is correct.')
        expect(res.text).toContain('If you pasted the web address, check you copied the entire address.')
        expect(res.text).toContain('Return to Non-residential locations')
      })
  })

  it('should render content without stack in production mode', () => {
    return request(appWithAllRoutes({ production: true }))
      .get('/unknown')
      .expect(404)
      .expect('Content-Type', /html/)
      .expect(res => {
        expect(res.text).toContain('Page not found')
        expect(res.text).toContain('If you typed the web address, check it is correct.')
        expect(res.text).toContain('If you pasted the web address, check you copied the entire address.')
        expect(res.text).toContain('Return to Non-residential locations')
      })
  })
})

describe('form wizard journey errors', () => {
  const wizardError = (message: string, code: string, redirect?: string) =>
    Object.assign(new Error(message), { code, redirect })

  const appRaising = (error: Error, baseUrl?: string) => {
    const wizardApp = express()
    wizardApp.set('view engine', 'njk')
    nunjucksSetup(wizardApp)
    wizardApp.use((req, res, next) => {
      if (baseUrl) res.locals.baseUrl = baseUrl
      next(error)
    })
    wizardApp.use(errorHandler(true))
    return wizardApp
  }

  it('sends a step opened out of order to the step the wizard allows', () => {
    return request(
      appRaising(
        wizardError('Missing prereq for this step', 'MISSING_PREREQ', '/location/abc/edit/details'),
        '/location/abc/edit',
      ),
    )
      .get('/location/abc/edit/check-your-answers')
      .expect(302)
      .expect('Location', '/location/abc/edit/details')
  })

  it('sends a step opened out of order to the list when no step is allowed', () => {
    return request(appRaising(wizardError('Missing prereq for this step', 'MISSING_PREREQ'), '/location/abc/archive'))
      .get('/location/abc/archive/confirm')
      .expect(302)
      .expect('Location', '/')
  })

  it('sends an expired session to the start of the journey', () => {
    return request(appRaising(wizardError('Session expired', 'SESSION_TIMEOUT'), '/location/abc/edit'))
      .post('/location/abc/edit/details')
      .expect(302)
      .expect('Location', '/location/abc/edit')
  })

  it('sends the user to the list when the journey start is not known', () => {
    return request(appRaising(wizardError('Session expired', 'SESSION_TIMEOUT')))
      .get('/location/abc/edit/details')
      .expect(302)
      .expect('Location', '/')
  })

  it('still shows the error page for any other error', () => {
    return request(appRaising(Object.assign(new Error('Something broke'), { code: 'OTHER' }), '/location/abc/edit'))
      .get('/location/abc/edit/details')
      .expect(500)
      .expect(res => expect(res.text).toContain('Sorry, there is a problem with this service'))
  })
})

describe('form wizard journey errors raised by the wizard itself', () => {
  // A two-step journey shaped like the edit and archive journeys, to check the wizard's own errors reach
  // the error handler with what it needs.
  const wizardApp = () => {
    const testApp = express()
    testApp.set('view engine', 'njk')
    nunjucksSetup(testApp)
    testApp.use(cookieParser())
    testApp.use(setUpWebSession())
    testApp.use(express.urlencoded({ extended: true }))
    const journey = express.Router({ mergeParams: true })
    journey.use(
      wizard(
        {
          '/': { entryPoint: true, reset: true, resetJourney: true, skip: true, next: 'details' },
          '/details': { next: 'check-your-answers' },
          '/check-your-answers': {},
        },
        {},
        { name: 'test-journey', csrf: false },
      ),
    )
    testApp.use('/location/:locationId/edit', journey)
    testApp.use(errorHandler(true))
    return testApp
  }

  it('sends a step opened without the earlier steps to the list', () => {
    return request(wizardApp()).get('/location/abc/edit/check-your-answers').expect(302).expect('Location', '/')
  })

  it('sends a step opened ahead of the journey to the furthest step allowed', async () => {
    const agent = request.agent(wizardApp())
    await agent.get('/location/abc/edit').expect(302).expect('Location', '/location/abc/edit/details')
    return agent
      .get('/location/abc/edit/check-your-answers')
      .expect(302)
      .expect('Location', '/location/abc/edit/details')
  })

  it('sends a step submitted after the session has expired to the start of the journey, which carries on', async () => {
    const agent = request.agent(wizardApp())
    await agent
      .post('/location/abc/edit/details')
      .set('Cookie', 'hmpo-wizard-sc=1')
      .expect(302)
      .expect('Location', '/location/abc/edit')
    return agent
      .get('/location/abc/edit')
      .set('Cookie', 'hmpo-wizard-sc=1')
      .expect(302)
      .expect('Location', '/location/abc/edit/details')
  })
})

describe('exceptions in Application Insights', () => {
  const appRaising = (error: Error) => {
    const testApp = express()
    testApp.set('view engine', 'njk')
    nunjucksSetup(testApp)
    testApp.get('/prison/:prisonId', (req, res, next) => next(error))
    testApp.use(errorHandler(true))
    return testApp
  }

  it('records a server error as an exception', async () => {
    const error = new Error('Something broke')
    await request(appRaising(error)).get('/prison/TST?localName=Gym').expect(500)

    expect(reportException).toHaveBeenCalledWith(error, {
      method: 'GET',
      path: '/prison/TST',
      status: 500,
      apiStatus: undefined,
    })
  })

  it('records a failed API call as an exception, with its status', async () => {
    const error = Object.assign(new Error('Bad Request'), { responseStatus: 400 })
    await request(appRaising(error)).get('/prison/TST').expect(500)

    expect(reportException).toHaveBeenCalledWith(error, expect.objectContaining({ status: 500, apiStatus: 400 }))
  })

  it('does not record an error with a status below 500', async () => {
    await request(appRaising(Object.assign(new Error('Bad Request'), { status: 400 })))
      .get('/prison/TST')
      .expect(400)

    expect(reportException).not.toHaveBeenCalled()
  })

  it('does not record a page that was not found', async () => {
    await request(appRaising(Object.assign(new Error('Not found'), { status: 404 })))
      .get('/prison/TST')
      .expect(404)

    expect(reportException).not.toHaveBeenCalled()
  })
})
