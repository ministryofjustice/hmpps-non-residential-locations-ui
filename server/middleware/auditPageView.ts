import type { RequestHandler } from 'express'
import type { AuditService, PageViewEventDetails } from '@ministryofjustice/hmpps-audit-client'

import logger from '../../logger'

type PageViewAuditService = Pick<AuditService, 'logAuditEvent'>
type RenderCallback = (error: Error | null, html: string) => void

export default function auditPageView(auditService: PageViewAuditService): RequestHandler {
  return (req, res, next) => {
    const who = res.locals.user?.username

    if (!who) {
      logger.warn('Cannot audit page view: authenticated username is missing')
      next()
      return
    }

    const auditEvent: PageViewEventDetails = {
      who,
      correlationId: req.id,
      subjectType: 'NOT_APPLICABLE',
      details: { pageUrl: req.originalUrl },
    }

    res.prependOnceListener('close', () => {
      logPageView(auditService, auditEvent, 'VIEW_NON_RESI_ATTEMPT')
    })

    const originalRender = res.render.bind(res)

    res.render = (view: string, options?: object | RenderCallback, callback?: RenderCallback): void => {
      // Callback-based rendering is excluded because the caller controls how the HTML is used
      if (typeof options === 'function') {
        originalRender(view, options)
        return
      }

      if (callback) {
        originalRender(view, options, callback)
        return
      }

      originalRender(view, options, (error: Error, html: string) => {
        if (error) {
          next(error)
          return
        }

        res.send(html)

        if (res.statusCode >= 200 && res.statusCode < 300) {
          logPageView(auditService, auditEvent, 'VIEW_NON_RESI_SUCCESS')
        }
      })
    }

    next()
  }
}

function logPageView(
  auditService: PageViewAuditService,
  auditEvent: PageViewEventDetails,
  what: 'VIEW_NON_RESI_ATTEMPT' | 'VIEW_NON_RESI_SUCCESS',
): void {
  auditService.logAuditEvent({ ...auditEvent, what }, { throwOnError: false, logOnError: true }).catch(error => {
    logger.error(error, 'Failed to audit page view')
  })
}
