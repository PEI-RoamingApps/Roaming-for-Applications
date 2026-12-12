export interface PortalSessionResponse {
  subject: string
  username: string | null
  email: string | null
  roles: string[]
  organization: string | null
  scopes: string[]
  products: string[]
}

export type SessionState =
  | { kind: 'operator'; user: PortalSessionResponse }
  | { kind: 'developer'; user: PortalSessionResponse }
  | { kind: 'access-denied'; user: PortalSessionResponse }
  | { kind: 'anonymous' }

export type SessionCheckState = SessionState | { kind: 'loading' } | { kind: 'unavailable' }
export const SESSION_CHECK_TIMEOUT_MS = 15_000

export class SessionResponseError extends Error {
  constructor() {
    super('Portal returned an invalid session response')
    this.name = 'SessionResponseError'
  }
}

function parseSession(value: unknown): PortalSessionResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new SessionResponseError()
  const body = value as Record<string, unknown>
  if (
    typeof body.subject !== 'string' || !body.subject.trim() ||
    !(typeof body.username === 'string' || body.username === null) ||
    !(typeof body.email === 'string' || body.email === null) ||
    !Array.isArray(body.roles) || !body.roles.every(role => typeof role === 'string') ||
    !(typeof body.organization === 'string' || body.organization === null) ||
    !Array.isArray(body.scopes) || !body.scopes.every(scope => typeof scope === 'string') ||
    !Array.isArray(body.products) || !body.products.every(product => typeof product === 'string')
  ) throw new SessionResponseError()

  return {
    subject: body.subject,
    username: body.username,
    email: body.email,
    roles: body.roles,
    organization: body.organization,
    scopes: body.scopes,
    products: body.products,
  } as PortalSessionResponse
}

export async function getSession(signal?: AbortSignal): Promise<SessionState> {
  const response = await fetch('/api/auth/me', {
    method: 'GET',
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (response.status === 401) return { kind: 'anonymous' }
  if (!response.ok) throw new Error(`Portal authentication unavailable (HTTP ${response.status})`)
  const user = parseSession(await response.json())
  // An operator who is also a developer enters as operator and gets both menus.
  if (user.roles.includes('operator')) return { kind: 'operator', user }
  return { kind: user.roles.includes('app-provider') ? 'developer' : 'access-denied', user }
}

/** Recheck on return from the Portal and periodically while the dashboard remains open. */
export function watchSession(onState: (state: SessionCheckState) => void) {
  let inFlight: Promise<SessionCheckState | undefined> | undefined
  let controller: AbortController | undefined
  let disposed = false
  let hasCompletedCheck = false

  const check = () => {
    if (disposed) return Promise.resolve(undefined)
    if (inFlight) return inFlight
    const request = new AbortController()
    controller = request
    if (!hasCompletedCheck) onState({ kind: 'loading' })

    const unavailable = { kind: 'unavailable' } as const
    // Settle on abort even if the request or response body keeps waiting.
    const aborted = new Promise<SessionCheckState>(resolve => {
      request.signal.addEventListener('abort', () => resolve(unavailable), { once: true })
    })
    const deadline = setTimeout(() => request.abort(), SESSION_CHECK_TIMEOUT_MS)
    const response = getSession(request.signal).catch(() => unavailable)
    inFlight = Promise.race([response, aborted]).then(state => {
      if (disposed) return
      hasCompletedCheck = true
      onState(state)
      return state
    }).finally(() => {
      clearTimeout(deadline)
      inFlight = undefined
      controller = undefined
    })
    return inFlight
  }

  const revalidate = async () => {
    // A check started before the monitoring denial may reflect the previous session.
    await inFlight
    return check()
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') void check()
  }
  void check()
  window.addEventListener('focus', check)
  window.addEventListener('pageshow', check)
  document.addEventListener('visibilitychange', onVisible)
  const timer = window.setInterval(check, 60_000)

  return {
    revalidate,
    stop: () => {
      disposed = true
      controller?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', onVisible)
    },
  }
}
