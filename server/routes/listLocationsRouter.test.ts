import type { Express } from 'express'
import request from 'supertest'
import { appWithAllRoutes, user } from './testutils/appSetup'
import AuditService from '../services/auditService'
import LocationsService from '../services/locationsService'
import type { NonResidentialSummary } from '../@types/locationsApi/locationsApiTypes'

jest.mock('../services/auditService')
jest.mock('../services/locationsService')

const auditService = new AuditService(null) as jest.Mocked<AuditService>
const locationsService = new LocationsService(null) as jest.Mocked<LocationsService>

let app: Express

const mockLocationsResponse: NonResidentialSummary = {
  prisonId: 'TST',
  locations: {
    numberOfElements: 2,
    content: [
      {
        id: '1',
        prisonId: 'TST',
        localName: 'Gym',
        code: 'GYM',
        pathHierarchy: 'GYM',
        key: 'TST-GYM',
        locationType: 'APPOINTMENTS',
        status: 'ACTIVE',
        usedByGroupedServices: [],
        usedByServices: [],
        level: 1,
        permanentlyInactive: false,
        isLeafLevel: true,
      },
      {
        id: '2',
        prisonId: 'TST',
        localName: 'Chapel',
        code: 'CHAPEL',
        pathHierarchy: 'CHAPEL',
        key: 'TST-CHAPEL',
        locationType: 'APPOINTMENTS',
        status: 'ACTIVE',
        usedByGroupedServices: [],
        usedByServices: [],
        level: 1,
        permanentlyInactive: false,
        isLeafLevel: true,
      },
    ],
    pageable: { pageSize: 100, pageNumber: 0 },
    totalElements: 2,
    totalPages: 1,
  },
}

const mockServiceTypes: Array<{ key: string; description: string }> = [
  {
    key: 'APPOINTMENT',
    description: 'Appointments',
  },
  {
    key: 'HEARING_LOCATION',
    description: 'Adjudications - hearing location',
  },
]

beforeEach(() => {
  // Default mock for location counts - can be overridden in specific tests
  locationsService.getNonResidentialCounts.mockResolvedValue({
    prisonId: 'TST',
    statuses: { ACTIVE: 10, INACTIVE: 10, ARCHIVED: 10, DRAFT: 0 },
    serviceTypes: { APPOINTMENT: 10, HEARING_LOCATION: 10 },
  })
  locationsService.getServiceTypes.mockResolvedValue(mockServiceTypes)
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('GET /', () => {
  beforeEach(() => {
    app = appWithAllRoutes({
      services: { auditService, locationsService },
      userSupplier: () => user,
    })
  })

  it('should redirect to view for current caseload', () => {
    auditService.logPageView.mockResolvedValue(null)

    return request(app)
      .get('/')
      .expect('Content-Type', /text\/plain; charset=utf-8/)
      .expect(302)
      .expect('location', /prison\/TST/)
  })
})

describe('GET /prison/TST', () => {
  describe('for view-only user', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should render page with "View non-residential locations" heading', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect('Content-Type', /html/)
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('View non-residential locations')
        })
    })

    it('should have correct page title for view user', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(
            /<title>\s*Showing 2 results\s*-\s*View non-residential locations - Non-residential locations\s*<\/title>/,
          )
        })
    })

    it('should not display Actions column', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).not.toMatch(/<th[^>]*>Actions<\/th>/)
        })
    })

    it('should render breadcrumb with "View non-residential locations"', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('View non-residential locations')
        })
    })

    it('should not display Add a non-residential location button', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).not.toContain('Add a non-residential location')
        })
    })
  })

  describe('status filter', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should call service with the default status (ACTIVE) when no status provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should call service with specified statuses when filter provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=ARCHIVED')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ARCHIVED'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should call service with multiple statuses when multiple filters provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=ACTIVE&status=ARCHIVED')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE', 'ARCHIVED'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should render status filter checkboxes with counts', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)
      locationsService.getNonResidentialCounts.mockResolvedValue({
        prisonId: 'TST',
        statuses: { ACTIVE: 89, INACTIVE: 16, ARCHIVED: 10, DRAFT: 0 },
        serviceTypes: {},
      })

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Location status')
          expect(res.text).toContain('value="ACTIVE"')
          expect(res.text).toContain('value="INACTIVE"')
          expect(res.text).toContain('value="ARCHIVED"')
          expect(res.text).toContain('Active (89)')
          expect(res.text).toContain('Inactive (16)')
          expect(res.text).toContain('Archived (10)')
        })
    })

    it('should get all the filter counts in one call', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=INACTIVE&serviceType=APPOINTMENT')
        .expect(200)
        .expect(() => {
          // The counts do not depend on the filters chosen
          expect(locationsService.getNonResidentialCounts).toHaveBeenCalledTimes(1)
          expect(locationsService.getNonResidentialCounts).toHaveBeenCalledWith(undefined, 'TST')
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledTimes(1)
        })
    })

    it('should not fetch the list when every status is unticked, but still show the counts', () => {
      auditService.logPageView.mockResolvedValue(null)

      return request(app)
        .get('/prison/TST?status=NONE')
        .expect(200)
        .expect(res => {
          expect(locationsService.getNonResidentialLocations).not.toHaveBeenCalled()
          expect(locationsService.getNonResidentialCounts).toHaveBeenCalledTimes(1)
          expect(res.text).toContain('Active (10)')
        })
    })

    it('should have only ACTIVE checked by default', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          // Check ACTIVE checkbox is checked
          expect(res.text).toMatch(/value="ACTIVE"[^>]*checked/)
          // Check INACTIVE checkbox is NOT checked
          expect(res.text).not.toMatch(/value="INACTIVE"[^>]*checked/)
          // Check ARCHIVED checkbox is NOT checked (no 'checked' attribute near ARCHIVED value)
          expect(res.text).not.toMatch(/value="ARCHIVED"[^>]*checked/)
        })
    })

    it('should preserve status filter in pagination links', () => {
      auditService.logPageView.mockResolvedValue(null)
      const multiPageResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          totalPages: 3,
          totalElements: 100,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(multiPageResponse)

      return request(app)
        .get('/prison/TST?status=ACTIVE&status=ARCHIVED')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('status=ACTIVE')
          expect(res.text).toContain('status=ARCHIVED')
        })
    })
  })

  describe('service type filter', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should pass no service type filter to API when not provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should pass single service family type when one provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?serviceType=APPOINTMENT')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            ['APPOINTMENT'],
            null,
            150,
          )
        })
    })

    it('should pass multiple service types when more than one provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?serviceType=APPOINTMENT&serviceType=HEARING_LOCATION')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            ['APPOINTMENT', 'HEARING_LOCATION'],
            null,
            150,
          )
        })
    })

    it('should render service type checkboxes with counts', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)
      locationsService.getNonResidentialCounts.mockResolvedValue({
        prisonId: 'TST',
        statuses: { ACTIVE: 10, INACTIVE: 0, ARCHIVED: 0, DRAFT: 0 },
        serviceTypes: { APPOINTMENT: 15, HEARING_LOCATION: 42 },
      })

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Services that use non-residential locations')
          expect(res.text).toContain('value="APPOINTMENT"')
          expect(res.text).toContain('value="HEARING_LOCATION"')
          expect(res.text).toContain('Appointments (15)')
          expect(res.text).toContain('Adjudications - hearing location (42)')
        })
    })

    it('should show a count of 0 for a service type the counts do not include', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)
      locationsService.getNonResidentialCounts.mockResolvedValue({
        prisonId: 'TST',
        statuses: { ACTIVE: 10, INACTIVE: 0, ARCHIVED: 0, DRAFT: 0 },
        serviceTypes: { APPOINTMENT: 15 },
      })

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Appointments (15)')
          expect(res.text).toContain('Adjudications - hearing location (0)')
        })
    })

    it('should mark the selected service type checkboxes as checked', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?serviceType=HEARING_LOCATION')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(/value="HEARING_LOCATION"[^>]*checked/)
          expect(res.text).not.toMatch(/value="APPOINTMENT"[^>]*checked/)
        })
    })

    it('should preserve service type filter in pagination links', () => {
      auditService.logPageView.mockResolvedValue(null)
      const multiPageResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          totalPages: 3,
          totalElements: 100,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(multiPageResponse)

      return request(app)
        .get('/prison/TST?serviceType=APPOINTMENT')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('serviceType=APPOINTMENT')
        })
    })
  })

  describe('selected filter chips', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should render selected filter chips for selected statuses and services', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=ACTIVE&serviceType=APPOINTMENT')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Selected filters')
          expect(res.text).toContain('data-qa="selected-status-chips"')
          expect(res.text).toContain('data-qa="selected-service-chips"')
          expect(res.text).toContain('Active')
          expect(res.text).toContain('Appointments')
          expect(res.text).toContain('data-qa="reset-filters-link"')
        })
    })

    it('should not render the selected filters panel when no filters are applied', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=NONE')
        .expect(200)
        .expect(res => {
          expect(res.text).not.toContain('Selected filters')
        })
    })

    it('reset filters link should return to the active-only default', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=ARCHIVED&serviceType=HEARING_LOCATION')
        .expect(200)
        .expect(res => {
          // Reset returns to the default: active only, no service filter (not an empty status=NONE)
          const match = res.text.match(/href="([^"]+)"[^>]*data-qa="reset-filters-link"/)
          expect(match).toBeTruthy()
          expect(match[1]).toContain('status=ACTIVE')
          expect(match[1]).not.toContain('status=NONE')
          expect(match[1]).not.toContain('serviceType=')
        })
    })
  })

  describe('sorting', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should use default sort (localName,asc) when no sort param provided', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should pass through valid sort param with secondary sort by localName when sorting by status', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=status,desc')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            ['status,desc', 'localName,asc'],
            [],
            null,
            150,
          )
        })
    })

    it('should add secondary sort by localName when sorting by status ascending', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=status,asc')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            ['status,asc', 'localName,asc'],
            [],
            null,
            150,
          )
        })
    })

    it('should fall back to default sort key for invalid sort key', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=invalidKey,asc')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            'localName,asc',
            [],
            null,
            150,
          )
        })
    })

    it('should fall back to asc for invalid sort direction', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=status,invalid')
        .expect(200)
        .expect(() => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalledWith(
            undefined,
            'TST',
            undefined,
            ['ACTIVE'],
            ['status,asc', 'localName,asc'],
            [],
            null,
            150,
          )
        })
    })

    it('should preserve sort in pagination href template', () => {
      auditService.logPageView.mockResolvedValue(null)
      const multiPageResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          totalPages: 3,
          totalElements: 100,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(multiPageResponse)

      return request(app)
        .get('/prison/TST?sort=status,desc')
        .expect(200)
        .expect(res => {
          // The href template should contain the primary sort only (status,desc)
          // The secondary sort is added programmatically by the API
          expect(res.text).toContain('sort=status,desc')
        })
    })

    it('should include sortHrefTemplate in rendered page', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?status=ACTIVE')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('data-sort-href-template')
          expect(res.text).toContain('sort={sortKey},{sortDirection}')
        })
    })

    it('should render table with moj-sortable-table data-module', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('data-module="moj-sortable-table"')
        })
    })

    it('should render Location column with aria-sort ascending when sorted by localName,asc', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=localName,asc')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(/aria-sort="ascending" data-sort-key="localName"/)
        })
    })

    it('should render Status column with aria-sort descending when sorted by status,desc', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=status,desc')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(/aria-sort="descending" data-sort-key="status"/)
        })
    })

    it('should render unsorted columns with aria-sort none', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST?sort=localName,asc')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(/aria-sort="none" data-sort-key="status"/)
        })
    })
  })

  describe('"View all results" link', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: () => false,
      })
    })

    it('should render the link with size=<totalElements> when there is more than one page', () => {
      auditService.logPageView.mockResolvedValue(null)
      const multiPageResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          totalPages: 2,
          totalElements: 70,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(multiPageResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(/href="[^"]*size=70[^"]*"[^>]*data-qa="view-all-results-link"/)
          expect(res.text).toContain('View all results')
        })
    })

    it('should not render the link when only one page of results', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).not.toContain('data-qa="view-all-results-link"')
        })
    })

    it('should not render the link when viewing all results on a single page (size matches total)', () => {
      auditService.logPageView.mockResolvedValue(null)
      const singlePageAllResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          pageable: { pageSize: 70, pageNumber: 0 },
          totalPages: 1,
          totalElements: 70,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(singlePageAllResponse)

      return request(app)
        .get('/prison/TST?size=70')
        .expect(200)
        .expect(res => {
          expect(res.text).not.toContain('data-qa="view-all-results-link"')
        })
    })

    it('should preserve filters and sort in the view-all link', () => {
      auditService.logPageView.mockResolvedValue(null)
      const multiPageResponse = {
        ...mockLocationsResponse,
        locations: {
          ...mockLocationsResponse.locations,
          totalPages: 2,
          totalElements: 70,
        },
      }
      locationsService.getNonResidentialLocations.mockResolvedValue(multiPageResponse)

      return request(app)
        .get('/prison/TST?status=ACTIVE&serviceType=HEARING_LOCATION&sort=status,desc')
        .expect(200)
        .expect(res => {
          const match = res.text.match(/href="([^"]+)"[^>]*data-qa="view-all-results-link"/)
          expect(match).toBeTruthy()
          expect(match[1]).toContain('status=ACTIVE')
          expect(match[1]).toContain('serviceType=HEARING_LOCATION')
          expect(match[1]).toContain('sort=status,desc')
          expect(match[1]).toContain('size=70')
          expect(match[1]).not.toContain('page=')
        })
    })
  })

  describe('for edit user', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
        canAccess: permission => permission === 'edit_non_resi',
      })
    })

    it('should render page with "Edit non-residential locations" heading', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect('Content-Type', /html/)
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Edit non-residential locations')
        })
    })

    it('should have correct page title for edit user', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toMatch(
            /<title>\s*Showing 2 results\s*-\s*Edit non-residential locations - Non-residential locations\s*<\/title>/,
          )
        })
    })

    it('should display Actions column', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Actions')
        })
    })

    it('should display Change links', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          expect(res.text).toContain("href='/location/1/edit'")
          expect(res.text).toContain('Change')
        })
    })

    it('should render breadcrumb with "Edit the list of non-residential locations"', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect(200)
        .expect(res => {
          // Check the breadcrumb text appears in the breadcrumb element
          expect(res.text).toContain('Edit the list of non-residential locations')
          // Verify it's within a breadcrumb list item
          expect(res.text).toMatch(/govuk-breadcrumbs__list-item.*Edit the list of non-residential locations/s)
        })
    })

    it('should display Add a non-residential location button', () => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)

      return request(app)
        .get('/prison/TST')
        .expect('Content-Type', /html/)
        .expect(200)
        .expect(res => {
          expect(locationsService.getNonResidentialLocations).toHaveBeenCalled()
          expect(res.text).toContain('Add a non-residential location')
          expect(res.text).toContain('/add-location')
        })
    })
  })

  describe('caseload validation', () => {
    it('should return error when user does not have prison in caseloads', () => {
      const userWithoutCaseload = {
        ...user,
        caseloads: [{ id: 'OTHER', name: 'Other Prison (HMP)' }],
      }
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => userWithoutCaseload,
      })

      return request(app)
        .get('/prison/TST')
        .expect(403)
        .expect(res => {
          expect(res.text).toContain('<title>You do not have access to this prison - ')
          expect(res.text).toContain('TST is not one of your caseloads')
          expect(locationsService.getPrisonConfiguration).not.toHaveBeenCalled()
        })
    })

    it('should send a lower-case prison ID to the upper-case address, keeping the filters', () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
      })

      return request(app)
        .get('/prison/tst?status=ARCHIVED&page=2')
        .expect(302)
        .expect('Location', '/prison/TST?status=ARCHIVED&page=2')
    })

    describe('when the caseload is not a prison', () => {
      const centralAdminUser = {
        ...user,
        activeCaseload: { id: 'CADM_I', name: 'Central Administration Caseload For Hmps' },
        caseloads: [...user.caseloads, { id: 'CADM_I', name: 'Central Administration Caseload For Hmps' }],
      }

      beforeEach(() => {
        app = appWithAllRoutes({
          services: { auditService, locationsService },
          userSupplier: () => centralAdminUser,
        })
      })

      it('should ask the user to sign in with their prison account', () => {
        locationsService.getPrisonConfiguration.mockRejectedValue({ responseStatus: 400, message: 'Bad Request' })

        return request(app)
          .get('/prison/CADM_I')
          .expect(200)
          .expect(res => {
            expect(res.text).toContain('<title>Sign in with your prison account - ')
            expect(res.text).toContain('an account for Central Administration Caseload For Hmps, which is not a prison')
            expect(res.text).toContain('href="/sign-out"')
            expect(locationsService.getNonResidentialLocations).not.toHaveBeenCalled()
          })
      })

      it('should still show the error page for any other failure', () => {
        locationsService.getPrisonConfiguration.mockRejectedValue({ responseStatus: 500, message: 'Server Error' })

        return request(app)
          .get('/prison/CADM_I')
          .expect(500)
          .expect(res => expect(res.text).toContain('Sorry, there is a problem with this service'))
      })
    })
  })

  describe('caseload change', () => {
    const userAtCardiff = {
      ...user,
      activeCaseload: { id: 'CFI', name: 'Cardiff (HMP)' },
      caseloads: [
        { id: 'TST', name: 'Test (HMP)' },
        { id: 'CFI', name: 'Cardiff (HMP)' },
      ],
    }

    beforeEach(() => {
      auditService.logPageView.mockResolvedValue(null)
      locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)
    })

    it('redirects to the new caseload when the user has just switched', () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => userAtCardiff,
      })

      return request(app)
        .get('/prison/TST?caseload-switched-from=TST&caseload-switched-to=CFI')
        .expect(302)
        .expect('Location', '/prison/CFI')
    })

    it('drops the previous prison filters when redirecting', () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => userAtCardiff,
      })

      return request(app)
        .get('/prison/TST?status=ARCHIVED&page=3&caseload-switched-from=TST&caseload-switched-to=CFI')
        .expect(302)
        .expect('Location', '/prison/CFI')
    })

    it('only strips the switch parameters when the url already matches the active caseload', () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
      })

      return request(app)
        .get('/prison/TST?status=ARCHIVED&caseload-switched-from=CFI&caseload-switched-to=TST')
        .expect(302)
        .expect('Location', '/prison/TST?status=ARCHIVED')
    })

    it('leaves requests without the switch parameters untouched', () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
      })

      return request(app).get('/prison/TST').expect(200)
    })

    it('resolves a switch on the service root, for users without the header javascript', () => {
      // Without header.js there is no backUrl, so DPS falls back to the referer, which browsers
      // reduce to our origin. The root redirect already lands on the active caseload.
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => userAtCardiff,
      })

      return request(app)
        .get('/?caseload-switched-from=TST&caseload-switched-to=CFI')
        .expect(302)
        .expect('Location', 'prison/CFI')
    })

    it('does not carry the old prison filters into the new prison', async () => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => userAtCardiff,
      })
      const agent = request.agent(app)

      // Remember a filter against the prison the user is about to leave
      await agent.get('/prison/TST?status=ARCHIVED').expect(200)

      await agent
        .get('/prison/TST?status=ARCHIVED&caseload-switched-from=TST&caseload-switched-to=CFI')
        .expect(302)
        .expect('Location', '/prison/CFI')

      await agent
        .get('/prison/CFI')
        .expect(200)
        .expect(() => {
          const { calls } = locationsService.getNonResidentialLocations.mock
          expect(calls[calls.length - 1][3]).toEqual(['ACTIVE'])
        })
    })
  })

  describe('error handling', () => {
    beforeEach(() => {
      app = appWithAllRoutes({
        services: { auditService, locationsService },
        userSupplier: () => user,
      })
      auditService.logPageView.mockResolvedValue(null)
    })

    it('renders the generic error page when getNonResidentialLocations rejects', () => {
      locationsService.getNonResidentialLocations.mockRejectedValue(new Error('Some problem calling external api!'))

      return request(app)
        .get('/prison/TST')
        .expect('Content-Type', /html/)
        .expect(500)
        .expect(res => {
          expect(res.text).toContain('Sorry, there is a problem with this service')
          expect(res.text).toContain('Return to Non-residential locations')
        })
    })

    it('renders the generic error page when serviceType filter triggers an API error', () => {
      locationsService.getNonResidentialLocations.mockRejectedValue(new Error('Bad request'))

      return request(app)
        .get('/prison/TST?serviceType=xxx')
        .expect('Content-Type', /html/)
        .expect(500)
        .expect(res => {
          expect(res.text).toContain('Sorry, there is a problem with this service')
        })
    })

    it('renders the generic error page when getNonResidentialCounts rejects', () => {
      locationsService.getNonResidentialCounts.mockRejectedValue(new Error('Counts API failure'))

      return request(app)
        .get('/prison/TST')
        .expect('Content-Type', /html/)
        .expect(500)
        .expect(res => {
          expect(res.text).toContain('Sorry, there is a problem with this service')
        })
    })
  })
})

describe('filter memory', () => {
  let agent: ReturnType<typeof request.agent>

  beforeEach(() => {
    app = appWithAllRoutes({
      services: { auditService, locationsService },
      userSupplier: () => user,
    })
    agent = request.agent(app)
    auditService.logPageView.mockResolvedValue(null)
    locationsService.getNonResidentialLocations.mockResolvedValue(mockLocationsResponse)
  })

  const lastStatusesRequested = () => {
    const { calls } = locationsService.getNonResidentialLocations.mock
    return calls[calls.length - 1][3]
  }

  it('re-applies the filters and sort when the user returns to a bare list URL', async () => {
    await agent.get('/prison/TST?status=ARCHIVED&serviceType=HEARING_LOCATION&sort=status,desc').expect(200)

    await agent
      .get('/prison/TST')
      .expect(200)
      .expect(() => {
        expect(locationsService.getNonResidentialLocations).toHaveBeenLastCalledWith(
          undefined,
          'TST',
          undefined,
          ['ARCHIVED'],
          ['status,desc', 'localName,asc'],
          ['HEARING_LOCATION'],
          null,
          150,
        )
      })
  })

  it('keeps the remembered checkboxes ticked on return', async () => {
    await agent.get('/prison/TST?status=ARCHIVED').expect(200)

    await agent
      .get('/prison/TST')
      .expect(200)
      .expect(res => {
        expect(res.text).toMatch(/value="ARCHIVED"[^>]*checked/)
        expect(res.text).not.toMatch(/value="ACTIVE"[^>]*checked/)
      })
  })

  it('does not remember the page size, so "view all results" is not sticky', async () => {
    await agent.get('/prison/TST?status=ACTIVE&size=500').expect(200)

    await agent
      .get('/prison/TST')
      .expect(200)
      .expect(() => {
        const { calls } = locationsService.getNonResidentialLocations.mock
        expect(calls[calls.length - 1][7]).toEqual(150)
      })
  })

  it('lets an explicit filter override what was remembered', async () => {
    await agent.get('/prison/TST?status=ARCHIVED').expect(200)

    await agent
      .get('/prison/TST?status=INACTIVE')
      .expect(200)
      .expect(() => {
        expect(lastStatusesRequested()).toEqual(['INACTIVE'])
      })
  })

  it('starts a new session from the defaults', async () => {
    await agent.get('/prison/TST?status=ARCHIVED').expect(200)

    await request(app)
      .get('/prison/TST')
      .expect(200)
      .expect(() => {
        expect(lastStatusesRequested()).toEqual(['ACTIVE'])
      })
  })
})
