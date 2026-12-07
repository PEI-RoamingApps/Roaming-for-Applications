import { useEffect, useState } from 'react'
import { Sidebar, type Route } from './components/Sidebar'
import { useOperatorSession } from './components/SessionGuard'
import { useMonitoringEndpoint } from './hooks/useMonitoringEndpoint'
import { isAmbiguousScope, loadScope } from './lib/liveMonitoring'
import { parseProviderUsageSnapshot } from './lib/providerUsageSnapshot'
import { OverviewPage } from './pages/OverviewPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { ProviderUsageSnapshotPage } from './pages/ProviderUsageSnapshotPage'
import { demoZones } from './data/demoData'
import { ZonesPage } from './pages/ZonesPage'
import { ZoneDetailsPage } from './pages/ZoneDetailsPage'

const routes: Route[] = ['overview', 'zones', 'federation', 'history', 'settings']
const demoMode = import.meta.env.DEV && import.meta.env.VITE_MONITORING_DEMO_MODE === 'true'
const providerUsage = demoMode
  ? parseProviderUsageSnapshot(import.meta.env.VITE_PROVIDER_USAGE_SNAPSHOT)
  : null

function currentRoute(): Route {
  const fragment = window.location.hash.replace(/^#\/?/, '').toLowerCase()
  if (fragment === 'zones' || fragment.startsWith('zones/')) return 'zones'
  return routes.find(route => route === fragment) ?? 'overview'
}

function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute)
  useEffect(() => {
    const onChange = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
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
  const route = useHashRoute()
  const fragment = useHashLocation()
  const zoneId = fragment.startsWith('zones/') ? fragment.split('/')[1] : null
  const zone = demoMode && zoneId ? demoZones.find(item => item.id === zoneId) : null
  const snapshot = zoneId === 'provider-usage' ? providerUsage : null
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
    const title = snapshot ? 'Provider usage snapshot' : zone ? `${zone.name} Availability Zone` : route === 'overview' ? 'Infrastructure Overview' : route[0].toUpperCase() + route.slice(1)
    document.title = `${title} · OpenOP`
  }, [route, snapshot, zone])

  return (
    <div className={`shell min-h-screen bg-[#fafaf9] text-zinc-900 ${expanded ? 'is-expanded' : ''}`}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <Sidebar route={route} expanded={expanded} onToggle={() => setExpanded(value => !value)} operatorName={scope.data && !isAmbiguousScope(scope.data) ? scope.data.provider_id : 'Provider unavailable'} userName={user.username ?? user.subject} />
      <main id="main-content" tabIndex={-1} className="app-main mx-auto max-w-none px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <div className="mx-auto max-w-[1460px]">
          {route === 'overview' ? (
            <OverviewPage scope={scope} />
          ) : snapshot ? (
            <ProviderUsageSnapshotPage readings={snapshot} />
          ) : route === 'zones' && zone ? (
            <ZoneDetailsPage zone={zone} />
          ) : route === 'zones' && !demoMode ? (
            <section className="empty-state"><h1 className="text-2xl font-semibold">Zones</h1><p className="mt-2 text-zinc-600">Live zone details are not integrated yet.</p></section>
          ) : route === 'zones' && zoneId ? (
            <section className="empty-state" aria-labelledby="zone-not-found-title">
              <h1 id="zone-not-found-title" className="text-2xl font-semibold">Zone not found</h1>
              <p className="mt-2 max-w-md text-zinc-600">No local Availability Zone matches “{zoneId}”.</p>
              <a href="#/zones" className="primary-button mt-6">Return to Availability Zones</a>
            </section>
          ) : route === 'zones' ? (
            <ZonesPage zones={demoZones} hasProviderUsage={providerUsage !== null} />
          ) : (
            <PlaceholderPage route={route as Exclude<Route, 'overview' | 'zones'>} />
          )}
        </div>
      </main>
    </div>
  )
}
