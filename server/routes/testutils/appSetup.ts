import express, { Express } from 'express'
import { NotFound } from 'http-errors'

import { randomUUID } from 'crypto'
import { AuditService } from '@ministryofjustice/hmpps-audit-client'
import routes from '../listLocationsRouter'
import nunjucksSetup from '../../utils/nunjucksSetup'
import errorHandler from '../../errorHandler'
import type { Services } from '../../services'
import { HmppsUser } from '../../interfaces/hmppsUser'
import setUpWebSession from '../../middleware/setUpWebSession'
import setCanAccess from '../../middleware/setCanAccess'

jest.mock('@ministryofjustice/hmpps-audit-client')

export const user: HmppsUser = {
  name: 'FIRST LAST',
  userId: 'id',
  userUuid: '11111-11111-11111-11111-11111',
  token: 'token',
  username: 'user1',
  displayName: 'First Last',
  authSource: 'nomis',
  staffId: 1234,
  userRoles: ['MANAGE_RESIDENTIAL_LOCATIONS'],
  activeCaseload: {
    id: 'TST',
    name: 'Test (HMP)',
  },
  caseloads: [
    {
      id: 'TST',
      name: 'Test (HMP)',
    },
  ],
}

export const flashProvider = jest.fn()

function appSetup(
  services: Services,
  production: boolean,
  userSupplier: () => HmppsUser,
  canAccessFn: (permission: string) => boolean = () => true,
): Express {
  const app = express()

  app.set('view engine', 'njk')

  nunjucksSetup(app)
  app.use(setUpWebSession())
  app.use((req, res, next) => {
    req.user = userSupplier() as Express.User
    req.flash = flashProvider
    res.locals = {
      user: { ...req.user } as HmppsUser,
    }
    next()
  })
  app.use(setCanAccess())
  app.use((req, res, next) => {
    req.canAccess = canAccessFn
    res.locals.canAccess = req.canAccess
    next()
  })
  app.use((req, res, next) => {
    req.id = randomUUID()
    next()
  })
  app.use(express.json())
  app.use(express.urlencoded({ extended: true }))
  app.use(routes(services))
  app.use((req, res, next) => next(new NotFound()))
  app.use(errorHandler(production))

  return app
}

export function appWithAllRoutes({
  production = false,
  services = {
    auditService: new AuditService(null) as jest.Mocked<AuditService>,
  },
  userSupplier = () => user,
  canAccess = () => true,
}: {
  production?: boolean
  services?: Partial<Services>
  userSupplier?: () => HmppsUser
  canAccess?: (permission: string) => boolean
}): Express {
  return appSetup(services as Services, production, userSupplier, canAccess)
}
