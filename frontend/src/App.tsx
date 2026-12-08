import { lazy, Suspense, useEffect, useState } from 'react'
import { Sidebar, type Route } from './components/Sidebar'
import { useOperatorSession } from './components/SessionGuard'
import { useMonitoringEndpoint } from './hooks/useMonitoringEndpoint'
import { loadFederationInventory } from './lib/federationMonitoring'
import { isAmbiguousScope, loadScope } from './lib/liveMonitoring'
import { OverviewPage } from './pages/OverviewPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { LiveZonesPage } from './pages/LiveZonesPage'
import { LiveZoneDetailsRoute } from './pages/LiveZoneDetailsPage'
import { HistoryPage } from './pages/HistoryPage'
import { FederationPage } from './pages/FederationPage'

const routes: Route[] = ['overview', 'zones', 'federation', 'history', 'settings']
const DemoZonesRoute = import.meta.env.DEV && import.meta.env.VITE_MONITORING_DEMO_MODE === 'true'
  ? lazy(() => import('./pages/DemoZonesRoute'))
  : null

function routeFor(fragment: string): Route {
  if (fragment === 'zones' || fragment.startsWith('zones/')) return 'zones'
  if (fragment.startsWith('history/')) return 'history'
  return routes.find(route => route === fragment) ?? 'overview'
}

function useHashLocation(): string {
  const [fragment, setFragment] = useState(() => window.location.hash.replace(/^#\/?/, '').toLowerCase())
  useEffect(() => {
    const onChange = () => setFragment(window.location.hash.replace(/^#\/?/, '').toLowerCase())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return fragment
}

export default function App() {
  const user = useOperatorSession()
  const scope = useMonitoringEndpoint('scope', loadScope)
  const fragment = useHashLocation()
  const route = routeFor(fragment)
  const providerId = scope.data && !isAmbiguousScope(scope.data) ? scope.data.provider_id : null
  const federation = useMonitoringEndpoint(
    providerId && (route === 'overview' || route === 'federation') ? `federation:${providerId}` : null,
    signal => loadFederationInventory(providerId!, signal),
  )
  const zoneId = fragment.startsWith('zones/') ? fragment.slice('zones/'.length) : ''
  const historyZoneId = fragment.startsWith('history/') ? fragment.slice('history/'.length) : ''
  const liveZone = !DemoZonesRoute && zoneId ? scope.data?.zones.find(item => item.id.toLowerCase() === zoneId) : undefined
  const zoneName = liveZone?.name
  const [expanded, setExpanded] = useState(() => window.matchMedia('(min-width: 1024px)').matches)

  useEffect(() => {
    // Native <details> already support mouse, touch and keyboard activation.
    // Close open disclosures when focus moves elsewhere or Escape is pressed.
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      document.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(details => {
        if (!details.contains(event.target as Node)) details.open = false
      })
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      document.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(details => {
        details.open = false
        details.querySelector<HTMLElement>('summary')?.focus()
      })
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  useEffect(() => {
    if (DemoZonesRoute && route === 'zones') return
    const title = zoneName ? `${zoneName} Availability Zone` : route === 'overview' ? 'Infrastructure Overview' : route[0].toUpperCase() + route.slice(1)
    document.title = `${title} · OpenOP`
  }, [route, zoneName])

  return (
    <div className={`shell min-h-screen bg-[#fafaf9] text-zinc-900 ${expanded ? 'is-expanded' : ''}`}>
      <a href="#main-content" className="skip-link" onClick={event => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to main content</a>
      <Sidebar route={route} expanded={expanded} onToggle={() => setExpanded(value => !value)} operatorName={scope.data && !isAmbiguousScope(scope.data) ? scope.data.provider_id : 'Provider unavailable'} userName={user.username ?? user.subject} />
      <main id="main-content" tabIndex={-1} className="app-main mx-auto max-w-none px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <div className="mx-auto max-w-[1460px]">
          {route === 'overview' ? (
            <OverviewPage scope={scope} federation={federation} />
          ) : route === 'federation' ? (
            <FederationPage scope={scope} federation={federation} />
          ) : route === 'history' ? (
            <HistoryPage scope={scope} zoneId={historyZoneId} />
          ) : route === 'zones' ? (
            DemoZonesRoute ? (
              <Suspense fallback={<p role="status">Loading zone preview…</p>}>
                <DemoZonesRoute zoneId={zoneId} />
              </Suspense>
            ) : zoneId ? (
              <LiveZoneDetailsRoute zoneId={zoneId} zone={liveZone} scope={scope} />
            ) : (
              <LiveZonesPage scope={scope} />
            )
          ) : (
            <PlaceholderPage route={route} />
          )}
        </div>
      </main>
    </div>
  )
}
