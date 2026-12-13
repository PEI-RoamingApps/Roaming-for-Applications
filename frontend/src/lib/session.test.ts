import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getSession, SessionResponseError, watchSession, type PortalSessionResponse, type SessionCheckState } from './session'

const operator: PortalSessionResponse = {
  subject: 'example-uuid',
  username: 'maga-operator',
  email: 'operator@example.com',
  roles: ['operator', 'app-provider', 'default-roles-oop', 'offline_access', 'uma_authorization'],
  organization: null,
  scopes: [],
  products: [],
}
const developer: PortalSessionResponse = { ...operator, username: 'maga-developer', roles: ['app-provider'] }
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('allows a flat Portal response with the operator role', async () => {
  const controller = new AbortController()
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  await expect(getSession(controller.signal)).resolves.toEqual({ kind: 'operator', user: operator })
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', {
    method: 'GET', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/json' }, signal: controller.signal,
  })
})

it('lets a developer in, with operator taking precedence', async () => {
  fetchMock.mockResolvedValueOnce(Response.json(developer))
  await expect(getSession()).resolves.toEqual({ kind: 'developer', user: developer })
})

it('denies a flat Portal response without either role', async () => {
  const other = { ...developer, roles: ['offline_access'] }
  fetchMock.mockResolvedValueOnce(Response.json(other))
  await expect(getSession()).resolves.toEqual({ kind: 'access-denied', user: other })
})

it('accepts nullable identity fields and string products from CurrentUser', async () => {
  const user = { ...operator, username: null, email: null, products: ['monitoring'] }
  fetchMock.mockResolvedValueOnce(Response.json(user))
  await expect(getSession()).resolves.toEqual({ kind: 'operator', user })
})

it('retains the validated response fields and drops unexpected fields', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ ...operator, access_token: 'unexpected' }))
  await expect(getSession()).resolves.toEqual({ kind: 'operator', user: operator })
})

it('treats HTTP 401 as anonymous or expired', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
  await expect(getSession()).resolves.toEqual({ kind: 'anonymous' })
})

it.each([502, 503, 504])('reports HTTP %i as unavailable', async status => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status }))
  await expect(getSession()).rejects.toThrow(`Portal authentication unavailable (HTTP ${status})`)
})

it('propagates a network failure', async () => {
  const failure = new TypeError('Failed to fetch')
  fetchMock.mockRejectedValueOnce(failure)
  await expect(getSession()).rejects.toBe(failure)
})

it.each([
  null,
  {},
  { authenticated: true, user: operator },
  { ...operator, subject: null },
  { ...operator, subject: '   ' },
  { ...operator, username: 9 },
  { ...operator, email: undefined },
  { ...operator, roles: 'operator' },
  { ...operator, roles: ['operator', 7] },
  { ...operator, scopes: null },
  { ...operator, products: 'x' },
  { ...operator, products: ['monitoring', 7] },
])('rejects a malformed HTTP 200 response', async body => {
  fetchMock.mockResolvedValueOnce(Response.json(body))
  await expect(getSession()).rejects.toBeInstanceOf(SessionResponseError)
})

it('propagates request cancellation', async () => {
  fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true })
  }))
  const controller = new AbortController()
  const request = getSession(controller.signal)
  const result = expect(request).rejects.toMatchObject({ name: 'AbortError' })
  controller.abort()
  await result
})

function installEvents() {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const browser = new EventTarget()
  vi.stubGlobal('window', Object.assign(browser, { setInterval, clearInterval }))
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  vi.stubGlobal('document', page)
  return { browser, page }
}

async function flushSession() {
  await new Promise(resolve => setTimeout(resolve, 0))
}

it('revalidates on return without a loading transition and removes access after 401', async () => {
  const { browser } = installEvents()
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  await flushSession()
  expect(states.at(-1)).toMatchObject({ kind: 'operator' })

  browser.dispatchEvent(new Event('focus'))
  expect(states.at(-1)).toMatchObject({ kind: 'operator' })
  await flushSession()
  expect(states.at(-1)).toEqual({ kind: 'anonymous' })
  expect(states.map(state => state.kind)).toEqual(['loading', 'operator', 'anonymous'])
  expect(fetchMock).toHaveBeenCalledTimes(2)
  stop()
})

it('preserves the operator state across a successful background check of the same subject', async () => {
  const { browser } = installEvents()
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  fetchMock.mockResolvedValueOnce(Response.json({ ...operator, email: null }))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  await flushSession()
  browser.dispatchEvent(new Event('focus'))
  expect(states.map(state => state.kind)).toEqual(['loading', 'operator'])
  await flushSession()
  expect(states.map(state => state.kind)).toEqual(['loading', 'operator', 'operator'])
  expect(states.at(-1)).toMatchObject({ user: { subject: operator.subject, email: null } })
  stop()
})

it('reports a changed authenticated subject without retaining the previous session', async () => {
  const { browser } = installEvents()
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  fetchMock.mockResolvedValueOnce(Response.json({ ...operator, subject: 'another-subject' }))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  await flushSession()
  browser.dispatchEvent(new Event('focus'))
  await flushSession()
  expect(states.map(state => state.kind)).toEqual(['loading', 'operator', 'operator'])
  expect(states.at(-1)).toMatchObject({ user: { subject: 'another-subject' } })
  stop()
})

it('shows a retryable state after a failed check and recovers on return', async () => {
  const { browser } = installEvents()
  fetchMock.mockResolvedValueOnce(Response.json({ roles: ['operator'] }))
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  await flushSession()
  expect(states.at(-1)).toEqual({ kind: 'unavailable' })

  browser.dispatchEvent(new Event('focus'))
  await flushSession()
  expect(states.at(-1)).toMatchObject({ kind: 'operator' })
  stop()
})

it('removes operator access after a failed background check', async () => {
  const { browser } = installEvents()
  fetchMock.mockResolvedValueOnce(Response.json(operator))
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  await flushSession()
  browser.dispatchEvent(new Event('focus'))
  await flushSession()
  expect(states.map(state => state.kind)).toEqual(['loading', 'operator', 'unavailable'])
  stop()
})

it('checks on page visibility, pageshow, and the expiry interval without concurrent fetches', async () => {
  const { browser, page } = installEvents()
  let finish!: (response: Response) => void
  fetchMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  fetchMock.mockResolvedValue(Response.json(developer))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  browser.dispatchEvent(new Event('focus'))
  browser.dispatchEvent(new Event('pageshow'))
  page.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60_000)
  expect(fetchMock).toHaveBeenCalledTimes(1)

  finish(Response.json(operator))
  await flushSession()
  expect(states.at(-1)).toMatchObject({ kind: 'operator' })
  page.dispatchEvent(new Event('visibilitychange'))
  await flushSession()
  expect(states.at(-1)).toMatchObject({ kind: 'developer' })
  browser.dispatchEvent(new Event('pageshow'))
  await flushSession()
  vi.advanceTimersByTime(60_000)
  await flushSession()
  expect(fetchMock).toHaveBeenCalledTimes(4)
  stop()
})

it('aborts on cleanup and ignores a late result', async () => {
  installEvents()
  let finish!: (response: Response) => void
  fetchMock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const states: SessionCheckState[] = []
  const { stop } = watchSession(state => states.push(state))
  const signal = fetchMock.mock.calls[0][1]?.signal
  stop()
  expect(signal?.aborted).toBe(true)
  finish(Response.json(operator))
  await flushSession()
  expect(states).toEqual([{ kind: 'loading' }])
})
