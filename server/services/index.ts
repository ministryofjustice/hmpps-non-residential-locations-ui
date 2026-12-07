import { AuditServiceFactory } from '@ministryofjustice/hmpps-audit-client'
import config from '../config'
import logger from '../../logger'
import { dataAccess } from '../data'
import LocationsService from './locationsService'
import AuthService from './authService'
import ManageUsersService from './manageUsersService'
import FeComponentsService from './feComponentsService'

export const services = () => {
  const { applicationInfo, hmppsAuthClient, locationsApiClient, manageUsersApiClient, feComponentsClient } =
    dataAccess()

  return {
    applicationInfo,
    auditService: AuditServiceFactory.createInstance(config.sqs.audit, logger),
    locationsService: new LocationsService(locationsApiClient),
    manageUsersService: new ManageUsersService(manageUsersApiClient),
    authService: new AuthService(hmppsAuthClient),
    feComponentsService: new FeComponentsService(feComponentsClient),
  }
}

export type Services = ReturnType<typeof services>
