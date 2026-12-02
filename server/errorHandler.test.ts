import express, { type Express } from 'express'
import request from 'supertest'
import { appWithAllRoutes } from './routes/testutils/appSetup'
import errorHandler from './errorHandler'
import nunjucksSetup from './utils/nunjucksSetup'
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
