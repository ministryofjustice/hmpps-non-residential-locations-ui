import { Router } from 'express'

import type { Services } from '../services'
import type { Location } from '../@types/locationsApi/locationsApiTypes'
import logger from '../../logger'
import deriveLocationHierarchy from '../utils/deriveLocationHierarchy'
import validateCaseload from '../middleware/validateCaseload'
import handleCaseloadChange from '../middleware/handleCaseloadChange'
import asyncMiddleware from '../middleware/asyncMiddleware'
import logPageView from '../middleware/logPageView'
import { Page } from '../services/auditService'
import resolveFilterState, { DEFAULT_STATUSES, apiSortParam, buildQueryString } from '../utils/listFilterState'

export default function routes({ locationsService, auditService }: Services): Router {
  const router = Router()

  router.get('/', (req, res) => {
    return res.redirect(`prison/${res.locals.user.activeCaseload.id}`)
  })

  router.get(
    '/prison/:prisonId',
    (req, res, next) => {
      // Prison IDs are upper case. Send a lower-case one, e.g. /prison/cfi, to the upper-case address.
      const prisonId = req.params.prisonId as string
      if (prisonId !== prisonId.toUpperCase()) {
        const queryStart = req.originalUrl.indexOf('?')
        const query = queryStart === -1 ? '' : req.originalUrl.substring(queryStart)
        return res.redirect(`/prison/${encodeURIComponent(prisonId.toUpperCase())}${query}`)
      }
      res.locals.prisonId = prisonId
      return next()
    },
    handleCaseloadChange(),
    validateCaseload(),
    logPageView(auditService, Page.LIST_NON_RESIDENTIAL_LOCATIONS),
    asyncMiddleware(async (req, res, next) => {
      const { systemToken } = req.session
      const { prisonId } = res.locals

      try {
        logger.info(`Getting prison configuration for ${prisonId}`)
        await locationsService.getPrisonConfiguration(systemToken, prisonId)
      } catch (error) {
        // The API rejects an ID that is not a prison's with 400. This happens when the user has signed in with a
        // central administration (CADM_I) account, which has no prisons: ask them to sign in with their prison
        // account instead.
        if (error.responseStatus === 400) {
          logger.info(`${prisonId} is not a prison, asking the user to sign in with their prison account`)
          const caseload = res.locals.user.caseloads.find(c => c.id === prisonId)
          return res.render('pages/errors/notAPrison', { caseloadName: caseload?.name || prisonId })
        }
        logger.error(`Error getting prison configuration for ${prisonId}. Prison may not exist.  ${error}`)
        return next(error)
      }

      req.session.prisonId = prisonId

      const { page } = req.query

      const canEdit = req.canAccess('edit_non_resi')

      // Set breadcrumb based on permission
      res.locals.breadcrumbs = res.locals.breadcrumbs || []
      res.locals.title = canEdit ? 'Edit non-residential locations' : 'View non-residential locations'
      res.locals.breadcrumbs.push({
        title: canEdit ? 'Edit the list of non-residential locations' : 'View non-residential locations',
        href: '/',
      })

      // The filter state for this request, restoring the user's remembered filters when they
      // have come back to the list without asking for anything specific.
      const filterState = resolveFilterState(req, prisonId)
      const {
        statuses: selectedStatuses,
        serviceTypes: selectedServiceTypes,
        sort: sortParam,
        size: pageSize,
        localName: wildcardName,
      } = filterState

      const pageNo = page && !Number.isNaN(Number(page)) ? Number(page) - 1 : null
      const sortParamForApi = apiSortParam(sortParam)

      // The service types for the service filter, the number of locations for each status and each service
      // type (one call), and the page of locations, all at once since none depends on another. The list is
      // filtered at the individual service-type level (e.g. "Adjudications - hearing location") rather than
      // by service family. With no status selected the list is empty, so it is not fetched.
      const [serviceTypes, counts, locationsResult] = await Promise.all([
        locationsService.getServiceTypes(systemToken),
        locationsService.getNonResidentialCounts(systemToken, prisonId),
        selectedStatuses.length === 0
          ? null
          : locationsService.getNonResidentialLocations(
              systemToken,
              prisonId,
              pageNo ? `${pageNo}` : undefined,
              selectedStatuses,
              sortParamForApi,
              selectedServiceTypes,
              wildcardName,
              pageSize,
            ),
      ])

      const statusCounts = {
        ACTIVE: counts.statuses.ACTIVE ?? 0,
        INACTIVE: counts.statuses.INACTIVE ?? 0,
        ARCHIVED: counts.statuses.ARCHIVED ?? 0,
      }

      const serviceTypeOptions = serviceTypes.map(type => ({
        key: type.key,
        description: type.description,
        count: counts.serviceTypes[type.key] ?? 0,
        checked: selectedServiceTypes.includes(type.key),
      }))

      const statusLabels: Record<string, string> = {
        ACTIVE: 'Active',
        INACTIVE: 'Inactive',
        ARCHIVED: 'Archived',
      }

      const statusChips = selectedStatuses.map(s => ({
        label: statusLabels[s] || s,
        removeHref: buildQueryString({ ...filterState, statuses: selectedStatuses.filter(x => x !== s) }),
      }))

      const serviceChips = selectedServiceTypes.map(key => {
        const type = serviceTypes.find(t => t.key === key)
        return {
          label: type ? type.description : key,
          removeHref: buildQueryString({
            ...filterState,
            serviceTypes: selectedServiceTypes.filter(x => x !== key),
          }),
        }
      })

      const hasSelectedFilters = statusChips.length > 0 || serviceChips.length > 0
      // "Reset filters" returns to the active-only default (not an empty list): default statuses,
      // no service filter, no name search. Sort is left as-is.
      const resetHref = buildQueryString({
        ...filterState,
        statuses: DEFAULT_STATUSES,
        serviceTypes: [],
        localName: null,
      })

      // No status selected, so the list was not fetched: show an empty result
      if (!locationsResult) {
        const emptyLocations = {
          content: [] as never[],
          numberOfElements: 0,
          pageable: { pageSize, pageNumber: 0 },
          totalElements: 0,
          totalPages: 0,
        }

        res.locals.paginationLocals = {
          totalPages: 0,
          pageSize,
          currentPage: 0,
          totalRows: 0,
          rowCount: 0,
          rowFrom: 0,
          rowTo: 0,
          hrefTemplate: `${buildQueryString(filterState)}&page={page}`,
        }

        return res.render('pages/index', {
          ...res.locals,
          locations: emptyLocations,
          canEdit,
          selectedStatuses,
          selectedServiceTypes,
          statusCounts,
          serviceTypeOptions,
          statusChips,
          serviceChips,
          hasSelectedFilters,
          resetHref,
          sort: sortParam,
          sortHrefTemplate: `${buildQueryString({ ...filterState, sort: '{sortKey},{sortDirection}' })}`,
          viewAllHref: null as string | null,
        })
      }

      const { locations } = locationsResult
      const { pageable } = locations

      // Attach derived parent/hierarchy display strings so the locations table can show
      // which parent each (identically-named) child belongs to. Derived from the API's
      // structured `locationHierarchy` so the Nunjucks template stays presentation-only.
      //
      // A parent hidden from the list (MAPB-670) is shown to users as archived, even though its
      // real status stays ACTIVE for the sake of consuming services. Mapping the display status
      // here means the status tag and the "no available actions" branch in the table both fall
      // out naturally, with no special-casing in the template.
      const locationsWithHierarchy = {
        ...locations,
        content: (locations.content ?? []).map((item: Location) => ({
          ...item,
          ...deriveLocationHierarchy(item.locationHierarchy),
          status: item.hiddenFromList ? 'ARCHIVED' : item.status,
        })),
      }

      const rowFrom = pageable.pageSize * pageable.pageNumber + 1
      const rowTo = rowFrom + locations.numberOfElements - 1

      // Build href template preserving status filter, service filter, and sort
      const hrefTemplate = `${buildQueryString(filterState)}&page={page}`
      const sortHrefTemplate = `${buildQueryString({ ...filterState, sort: '{sortKey},{sortDirection}' })}`
      const viewAllHref = buildQueryString({ ...filterState, size: locations.totalElements })

      res.locals.paginationLocals = {
        totalPages: locations.totalPages,
        pageSize: pageable.pageSize,
        currentPage: pageable.pageNumber,
        totalRows: locations.totalElements,
        rowCount: locations.numberOfElements,
        rowFrom,
        rowTo,
        hrefTemplate,
      }

      return res.render('pages/index', {
        ...res.locals,
        locations: locationsWithHierarchy,
        canEdit,
        selectedStatuses,
        selectedServiceTypes,
        statusCounts,
        serviceTypeOptions,
        statusChips,
        serviceChips,
        hasSelectedFilters,
        resetHref,
        sort: sortParam,
        sortHrefTemplate,
        viewAllHref,
      })
    }),
  )

  return router
}
