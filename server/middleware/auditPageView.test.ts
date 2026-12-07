import express from 'express'
import request from 'supertest'
import { AuditService } from '@ministryofjustice/hmpps-audit-client'

import auditPageView from './auditPageView'
import logger from '../../logger'

jest.mock('@ministryofjustice/hmpps-audit-client')
jest.mock('../../logger')

type RenderCallback = (error: Error | null, html: string) => void

const renderedHtml = '<html lang="en">page</html>'
const locationPage = '/prison/MDI'

let auditService: jest.Mocked<AuditService>

/**
 * Supplies an authenticated user and render stub before mounting auditing.
 * Routes then simulate successful, denied, redirected and failed requests.
 */
function appWithAuditing({
  username = 'user1',
  renderFails = false,
}: {
  username?: string | null
  renderFails?: boolean
} = {}): express.Express {
  const app = express()

  app.use((req, res, next) => {
    req.id = 'request123'
    res.locals.user = username ? { username } : undefined

    res.render = (_view: string, options?: object | RenderCallback, callback?: RenderCallback): void => {
      const renderCallback = typeof options === 'function' ? options : callback
      const error = renderFails ? new Error('render failed') : null

      if (renderCallback) {
        renderCallback(error, renderedHtml)
      } else if (error) {
        next(error)
      } else {
        res.send(renderedHtml)
      }
    }

    next()
  })

  app.get('*', auditPageView(auditService))

  app.get('/prison/:prisonId', (_req, res) => {
    res.render('pages/index')
  })

  app.get('/forbidden', (_req, res) => {
    res.status(403).render('pages/errors/403')
  })

  app.get('/redirects', (_req, res) => {
    res.redirect(locationPage)
  })

  app.get('/callback-render', (_req, res) => {
    res.render('pages/fragment', {}, (_error, html) => {
      res.send(`wrapped ${html}`)
    })
  })

  app.get('/callback-render-without-options', (_req, res) => {
    res.render('pages/fragment', (_error, html) => {
      res.send(`wrapped ${html}`)
    })
  })

  app.post('/', (_req, res) => {
    res.render('pages/index')
  })

  app.use((_error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).send('Internal server error')
  })

  return app
}

function loggedEvents() {
  return auditService.logAuditEvent.mock.calls.map(([event]) => event.what)
}

describe('auditPageView', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    auditService = new AuditService(null) as jest.Mocked<AuditService>
    auditService.logAuditEvent.mockResolvedValue(undefined)
  })

  it('logs a successful page render followed by an access attempt on close', async () => {
    await request(appWithAuditing()).get(locationPage).expect(200).expect(renderedHtml)

    expect(loggedEvents()).toEqual(['VIEW_NON_RESI_SUCCESS', 'VIEW_NON_RESI_ATTEMPT'])
  })

  it('includes the username, correlation id and original URL in both events', async () => {
    const pageUrl = `${locationPage}?status=ACTIVE`

    await request(appWithAuditing()).get(pageUrl).expect(200)

    const eventDetails = {
      who: 'user1',
      correlationId: 'request123',
      subjectType: 'NOT_APPLICABLE',
      details: { pageUrl },
    }
    const messageOptions = { throwOnError: false, logOnError: true }

    expect(auditService.logAuditEvent.mock.calls).toEqual([
      [{ ...eventDetails, what: 'VIEW_NON_RESI_SUCCESS' }, messageOptions],
      [{ ...eventDetails, what: 'VIEW_NON_RESI_ATTEMPT' }, messageOptions],
    ])
  })

  it('logs only an attempt for an unknown route', async () => {
    await request(appWithAuditing()).get('/no-such-page').expect(404)

    expect(loggedEvents()).toEqual(['VIEW_NON_RESI_ATTEMPT'])
  })

  it('logs only an attempt for a redirect', async () => {
    await request(appWithAuditing()).get('/redirects').expect(302)

    expect(loggedEvents()).toEqual(['VIEW_NON_RESI_ATTEMPT'])
  })

  it('logs only an attempt for a forbidden page', async () => {
    await request(appWithAuditing()).get('/forbidden').expect(403)

    expect(loggedEvents()).toEqual(['VIEW_NON_RESI_ATTEMPT'])
  })

  it('warns and continues without auditing when the username is missing', async () => {
    await request(appWithAuditing({ username: null }))
      .get(locationPage)
      .expect(200)
      .expect(renderedHtml)

    expect(auditService.logAuditEvent).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith('Cannot audit page view: authenticated username is missing')
  })

  it('does not audit POST submissions', async () => {
    await request(appWithAuditing()).post('/').expect(200).expect(renderedHtml)

    expect(auditService.logAuditEvent).not.toHaveBeenCalled()
  })

  it.each(['/callback-render', '/callback-render-without-options'])(
    'leaves callback-based rendering alone, auditing only the attempt',
    async path => {
      await request(appWithAuditing()).get(path).expect(200).expect(`wrapped ${renderedHtml}`)

      expect(loggedEvents()).toEqual(['VIEW_NON_RESI_ATTEMPT'])
    },
  )

  it('still serves the page when auditing rejects', async () => {
    const error = new Error('SQS is down')
    auditService.logAuditEvent.mockRejectedValue(error)

    await request(appWithAuditing()).get(locationPage).expect(200).expect(renderedHtml)

    expect(logger.error).toHaveBeenCalledWith(error, 'Failed to audit page view')
  })

  it('forwards render errors without logging a successful page view', async () => {
    await request(appWithAuditing({ renderFails: true }))
      .get(locationPage)
      .expect(500)
      .expect('Internal server error')

    expect(loggedEvents()).toEqual(['VIEW_NON_RESI_ATTEMPT'])
  })
})
