import type { Request, Response, NextFunction } from 'express'
import type { HTTPError, ResponseError } from 'superagent'
import logger from '../logger'
import { reportException } from './utils/azureAppInsights'

export default function createErrorHandler(production: boolean) {
  return (error: HTTPError, req: Request, res: Response, next: NextFunction): void => {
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
