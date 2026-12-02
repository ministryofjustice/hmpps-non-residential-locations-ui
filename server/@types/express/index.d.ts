import { HmppsUser } from '../../interfaces/hmppsUser'
import { FeComponentsMeta } from '../../data/feComponentsClient'
import { Location } from '../locationsApi/locationsApiTypes'
import { RememberedFilterState } from '../../utils/listFilterState'

export declare module 'express-session' {
  // Declare that the session will potentially contain these additional fields
  interface SessionData {
    nowInMinutes: number
    referrerUrl: string
    returnTo: string
    systemToken: string
    prisonId?: string
    // The locations list filters the user last chose, keyed by prison so switching
    // caseload does not carry one prison's filters over to another.
    nonResidentialListFilters?: Record<string, RememberedFilterState>
  }
}

interface AllLocals {
  /** Set by the form wizard to the start of the current journey, e.g. /location/{id}/edit */
  baseUrl?: string
  actions: { text: string; href: string; classes: string; preventDoubleClick?: boolean }[]
  stack?: string
  status?: number
  message?: string
  errorlist: FormWizard.Controller.Error[]
  errorText?: string
  backLink: string
  cancelLink: string
  buttonText: string
  breadcrumbs?: {
    title: string
    href: string
  }[]
  title: string
  locationDetails: Location
  locationId: string
  options: FormWizard.Request['form']['options']
  prisonId: string
  canAccess?: (permission: string) => boolean
  cspNonce?: string
  user?: HmppsUser
  paginationLocals?: PaginationLocals
  titleCaption?: string
  validationErrors: { text: string; href: string }[]
  values: FormWizard.Values
  fields: FormWizard.Fields
  nonResiUsageTypes?: ReferenceData[]
  production: boolean
  serviceTypes?: ReferenceData[]
  serviceFamilyTypes?: ReferenceData[]
  servicesAffected?: string[]
  isInactive?: boolean
  feComponents?: {
    header?: string
    footer?: string
    cssIncludes?: string[]
    jsIncludes?: string[]
    meta?: FeComponentsMeta
  }
}

type TypedLocals = Partial<AllLocals>

interface PaginationLocals {
  totalPages: number
  pageSize: number
  currentPage: number
  totalRows: number
  rowCount: number
  rowFrom: number
  rowTo: number
  hrefTemplate: string
}

export declare module 'express' {
  interface Response {
    locals: TypedLocals
  }
}
export declare global {
  namespace Express {
    interface User {
      activeCaseload?: {
        id: string
        name: string
      }
      authSource: string
      caseloads?: {
        id: string
        name: string
      }[]
      displayName?: string
      name?: string
      staffId?: number
      token: string
      userId?: string
      username: string
      userRoles?: string[]
    }

    interface Flash {
      title: string
      content: string
    }

    interface Request {
      verified?: boolean
      id: string
      logout(done: (err: unknown) => void): void
      services?: Services
      flash(message: string): Flash[]
      flash(type: string, message: Flash): Flash[]
      canAccess: (permission: string) => boolean
      featureFlags?: (typeof config)['featureFlags']
    }

    interface Locals {
      user?: HmppsUser
    }
  }
}
