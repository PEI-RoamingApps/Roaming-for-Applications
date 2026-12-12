import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { MonitoringAccessProvider } from '../hooks/monitoringAccess'
import { watchSession, type PortalSessionResponse, type SessionCheckState } from '../lib/session'

const Session = createContext<PortalSessionResponse | null>(null)

export function useSession(): PortalSessionResponse {
  const session = useContext(Session)
  if (!session) throw new Error('A signed-in session is required')
  return session
}

const portalLogin = import.meta.env.VITE_PORTAL_LOGIN_URL ?? `http://${window.location.hostname}:30082/api/auth/login`

export function SessionGuard({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionCheckState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const watcher = useRef<ReturnType<typeof watchSession> | null>(null)

  useEffect(() => {
    const session = watchSession(setState)
    watcher.current = session
    return () => {
      session.stop()
      watcher.current = null
    }
  }, [attempt])

  if (state.kind === 'operator' || state.kind === 'developer') {
    const { kind, user } = state
    async function revalidate() {
      const session = await watcher.current?.revalidate()
      return session?.kind === kind && session.user.subject === user.subject
    }
    return (
      <Session.Provider key={`${kind}:${user.subject}`} value={user}>
        <MonitoringAccessProvider revalidate={revalidate}>{children}</MonitoringAccessProvider>
      </Session.Provider>
    )
  }

  const title = {
    loading: 'Checking your session',
    anonymous: 'Sign in to OpenOP',
    'access-denied': 'Access required',
    unavailable: 'Authentication unavailable',
  }[state.kind]

  return (
    <main className="min-h-screen bg-[#fafaf9] px-4 py-16 text-zinc-900" aria-busy={state.kind === 'loading'}>
      <section className="mx-auto max-w-lg rounded-xl border border-zinc-200 bg-white p-8 shadow-sm" aria-labelledby="session-title">
        <p className="text-sm font-semibold text-blue-700">OpenOP · Control Center</p>
        <h1 id="session-title" className="mt-4 text-2xl font-semibold">{title}</h1>
        {state.kind === 'anonymous' && (
          <>
            <p className="mt-3 text-zinc-600">Sign in through the OpenOP Portal, then return to this dashboard.</p>
            <a className="primary-button mt-6 inline-block" href={portalLogin}>Open Portal login</a>
          </>
        )}
        {state.kind === 'access-denied' && <p className="mt-3 text-zinc-600">Your account has neither the operator nor the application provider role. Ask the platform administrator for access.</p>}
        {state.kind === 'unavailable' && (
          <>
            <p className="mt-3 text-zinc-600">Your session could not be checked. Try again.</p>
            <button type="button" className="primary-button mt-6" onClick={() => {
              setState({ kind: 'loading' })
              setAttempt(value => value + 1)
            }}>Retry</button>
          </>
        )}
      </section>
    </main>
  )
}
