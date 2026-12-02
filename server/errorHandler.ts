import type { Request, Response, NextFunction } from 'express'
import type { HTTPError, ResponseError } from 'superagent'
import logger from '../logger'
import { reportException } from './utils/azureAppInsights'

/**
 * Errors the form wizard (hmpo-form-wizard) raises when a journey cannot carry on from where the user is. Neither
 * is a fault, so the user is sent on rather than shown the error page.
 */
type JourneyError = { code?: string; redirect?: string }

/** Where to send the user for a form wizard journey error, or undefined if it is not one */
function journeyErrorDestination(error: JourneyError, res: Response): string | undefined {
  // The session expired part way through a journey: start the journey again. The wizard sets
  // res.locals.baseUrl to the start of the journey, e.g. /location/{id}/edit.
  if (error.code === 'SESSION_TIMEOUT') return res.locals.baseUrl || '/'

  // A step was opened out of order. The wizard sets `redirect` to the furthest step the user may go to. Without
  // one, the journey has usually just finished (each journey clears its history when it saves) and the user has
  // pressed the back button or opened a saved link, so go to the list rather than start the change again.
  if (error.code === 'MISSING_PREREQ') return error.redirect || '/'

  return undefined
}

export default function createErrorHandler(production: boolean) {
  return (error: HTTPError, req: Request, res: Response, next: NextFunction): void => {
    const destination = journeyErrorDestination(error as JourneyError, res)
    if (destination) {
      logger.info(
        `${error.message} for '${req.originalUrl}', user '${res.locals.user?.username}': going to ${destination}`,
      )
      return res.redirect(destination)
    }

    logger.error(`Error handling request for '${req.originalUrl}', user '${res.locals.user?.username}'`, error)

    const errorStatus = 'responseStatus' in error ? error.responseStatus : (error as ResponseError).status

    if (error.status === 401 || error.status === 403) {
      logger.info('Logging user out')
      return res.redirect('/sign-out')
    }

    if (error.message === 'Caseload is not accessible by this user.') {
      logger.info(error.message)
    }

    if (!production) {
      res.locals.message = error.message
      res.locals.status = errorStatus as number
      res.locals.stack = production ? null : error.stack
      res.locals.errorText = error.text
    }

    if (errorStatus === 404) {
      res.status(404)
      return res.render('pages/errors/404', { production })
    }

    const status = error.status || 500
    res.status(status)

    // A fault: record it as an exception, linked to the request, as well as in the log
    if (status >= 500) {
      // The path without its query string, which can hold the free-text name search. The status of the API call,
      // if a failed call caused this.
      reportException(error, {
        method: req.method,
        path: req.path,
        status,
        apiStatus: 'responseStatus' in error ? error.responseStatus : undefined,
      })
    }

    return res.render('pages/errors/generic')
  }
}
