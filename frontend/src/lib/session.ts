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
  | { kind: 'access-denied'; user: PortalSessionResponse }
  | { kind: 'anonymous' }

export type SessionCheckState = SessionState | { kind: 'loading' } | { kind: 'unavailable' }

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
  return user.roles.includes('operator') ? { kind: 'operator', user } : { kind: 'access-denied', user }
}

/** Recheck on return from the Portal and periodically while the dashboard remains open. */
export function watchSession(onState: (state: SessionCheckState) => void): () => void {
  let controller: AbortController | null = null
  let disposed = false
  let hasCompletedCheck = false

  const check = () => {
    if (disposed || controller) return
    const request = new AbortController()
    controller = request
    if (!hasCompletedCheck) onState({ kind: 'loading' })
    getSession(request.signal).then(
      state => {
        if (!disposed && !request.signal.aborted) {
          hasCompletedCheck = true
          onState(state)
        }
      },
      () => {
        if (!disposed && !request.signal.aborted) {
          hasCompletedCheck = true
          onState({ kind: 'unavailable' })
        }
      },
    ).finally(() => {
      if (controller === request) controller = null
    })
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') check()
  }
  check()
  window.addEventListener('focus', check)
  window.addEventListener('pageshow', check)
  document.addEventListener('visibilitychange', onVisible)
  const timer = window.setInterval(check, 60_000)

  return () => {
    disposed = true
    controller?.abort()
    window.clearInterval(timer)
    window.removeEventListener('focus', check)
    window.removeEventListener('pageshow', check)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
