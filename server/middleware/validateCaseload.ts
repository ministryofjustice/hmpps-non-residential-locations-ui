import { type NextFunction, Request, type Response } from 'express'
import logger from '../../logger'

/**
 * Shows an access page, with status 403, for a prison that is not in the user's caseloads.
 * Rendered here rather than passed to the error handler, which signs the user out on a 403.
 */
export default function validateCaseload() {
  return async (_req: Request, res: Response, next: NextFunction) => {
    const { user, prisonId } = res.locals
    if (!user.caseloads.find(caseload => caseload.id === prisonId)) {
      logger.info(`Caseload ${prisonId} is not accessible by this user.`)
      res.status(403)
      res.render('pages/errors/noPrisonAccess', { prisonId })
      return
    }

    next()
  }
}
