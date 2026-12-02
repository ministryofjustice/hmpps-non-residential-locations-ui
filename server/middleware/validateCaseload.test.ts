import validateCaseload from './validateCaseload'

describe('validateCaseload', () => {
  let req: any
  let res: any
  let next: jest.Mock

  beforeEach(() => {
    req = {}
    res = {
      locals: {
        user: { caseloads: [{ id: 'TST' }] },
        prisonId: 'TST',
      },
      status: jest.fn(),
      render: jest.fn(),
    }
    next = jest.fn()
  })

  it('calls next with no error if caseload is accessible', async () => {
    await validateCaseload()(req, res, next)
    expect(next).toHaveBeenCalledWith()
    expect(res.render).not.toHaveBeenCalled()
  })

  it('shows the access page with status 403 if caseload is not in users caseloads', async () => {
    res.locals.prisonId = 'MDI'
    await validateCaseload()(req, res, next)
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.render).toHaveBeenCalledWith('pages/errors/noPrisonAccess', { prisonId: 'MDI' })
  })
})
