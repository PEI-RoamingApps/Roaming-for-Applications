import { lazy, Suspense, useEffect, useState } from 'react'
import { Sidebar, type Route } from './components/Sidebar'
import { useSession } from './components/SessionGuard'
import { useMonitoringEndpoint } from './hooks/useMonitoringEndpoint'
import { loadPartnerFederations } from './lib/federationApi'
import { loadFederationInventory } from './lib/federationMonitoring'
import { isAmbiguousScope, loadScope, loadZoneCapacity } from './lib/liveMonitoring'
import { AlertsPage } from './pages/AlertsPage'
import { ApplicationsPage } from './pages/ApplicationsPage'
import { OverviewPage } from './pages/OverviewPage'
import { LiveZonesPage } from './pages/LiveZonesPage'
import { LiveZoneDetailsRoute } from './pages/LiveZoneDetailsPage'
import { HistoryPage } from './pages/HistoryPage'
import { FederationPage } from './pages/FederationPage'
import { FederationPartnerPage } from './pages/FederationPartnerPage'

const operatorRoutes: Route[] = ['overview', 'zones', 'federation', 'alerts', 'history']
const developerRoutes: Route[] = ['applications']
const DemoZonesRoute = import.meta.env.DEV && import.meta.env.VITE_MONITORING_DEMO_MODE === 'true'
  ? lazy(() => import('./pages/DemoZonesRoute'))
  : null

/** Only the pages of the user's roles exist for them; anything else opens their first page. */
function routeFor(fragment: string, routes: Route[]): Route {
  const section = fragment.split('/')[0]
  return routes.find(route => route === section) ?? routes[0]
}

function useHashLocation(): string {
  const [fragment, setFragment] = useState(() => window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase())
  useEffect(() => {
    const onChange = () => {
      setFragment(window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase())
      // Move focus with navigation so keyboard users reach the new page content.
      document.getElementById('main-content')?.focus()
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return fragment
}

export default function App() {
  const user = useSession()
  const isOperator = user.roles.includes('operator')
  const routes = [
    ...(isOperator ? operatorRoutes : []),
    ...(user.roles.includes('app-provider') ? developerRoutes : []),
  ]
  const scope = useMonitoringEndpoint(isOperator ? 'scope' : null, loadScope)
  const fragment = useHashLocation()
  const route = routeFor(fragment, routes)
  const providerId = scope.data && !isAmbiguousScope(scope.data) ? scope.data.provider_id : null
  const federation = useMonitoringEndpoint(
    providerId && (route === 'overview' || route === 'federation') ? `federation:${providerId}` : null,
    signal => loadFederationInventory(providerId!, signal),
  )
  const appId = fragment.startsWith('applications/') ? fragment.slice('applications/'.length) : ''
  const partnerId = fragment.startsWith('federation/') ? fragment.slice('federation/'.length) : ''
  const partnerFederations = useMonitoringEndpoint(route === 'federation' ? 'partner-federations' : null, loadPartnerFederations)
  const zoneId = fragment.startsWith('zones/') ? fragment.slice('zones/'.length) : ''
  const historyZoneId = fragment.startsWith('history/') ? fragment.slice('history/'.length) : ''
  const liveZone = !DemoZonesRoute && zoneId ? scope.data?.zones.find(item => item.id.toLowerCase() === zoneId) : undefined
  const zoneCapacity = useMonitoringEndpoint(
    isOperator && !DemoZonesRoute && route === 'zones' && !zoneId ? 'zone-capacity' : null,
    loadZoneCapacity,
  )
  const zoneName = liveZone?.name
  const [expanded, setExpanded] = useState(() => window.matchMedia('(min-width: 1024px)').matches)

  useEffect(() => {
    // The profile is a popover. In-page disclosures stay open until the user closes them.
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      const profile = document.querySelector<HTMLDetailsElement>('.profile-details[open]')
      if (profile && !profile.contains(event.target)) profile.open = false
    }
    const collapseNarrowRail = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('.app-main, .skip-link') &&
          window.matchMedia('(max-width: 767px)').matches) {
        setExpanded(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !(event.target instanceof Element)) return
      const profile = event.target.closest<HTMLDetailsElement>('.profile-details[open]')
      if (profile) {
        profile.open = false
        profile.querySelector<HTMLElement>('summary')?.focus()
      } else if (event.target.closest('.shell.is-expanded .sidebar') &&
                 window.matchMedia('(max-width: 767px)').matches) {
        setExpanded(false)
        document.querySelector<HTMLButtonElement>('.sidebar-footer button')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', collapseNarrowRail)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', collapseNarrowRail)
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
      <Sidebar route={route} routes={routes} expanded={expanded} onToggle={() => setExpanded(value => !value)} operatorName={!isOperator ? null : scope.data && !isAmbiguousScope(scope.data) ? scope.data.provider_id : 'Provider unavailable'} userName={user.username ?? user.subject} />
      <main id="main-content" tabIndex={-1} className="app-main mx-auto max-w-none px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
        <div className="mx-auto max-w-[1460px]">
          {route === 'applications' ? (
            <ApplicationsPage appId={appId} />
          ) : route === 'overview' ? (
            <OverviewPage scope={scope} federation={federation} />
          ) : route === 'federation' && partnerId ? (
            <FederationPartnerPage key={partnerId} partnerId={partnerId} states={partnerFederations} />
          ) : route === 'federation' ? (
            <FederationPage scope={scope} federation={federation} states={partnerFederations} />
          ) : route === 'alerts' ? (
            <AlertsPage />
          ) : route === 'history' ? (
            <HistoryPage scope={scope} zoneId={historyZoneId} />
          ) : (
            DemoZonesRoute ? (
              <Suspense fallback={<p role="status">Loading zone preview…</p>}>
                <DemoZonesRoute zoneId={zoneId} />
              </Suspense>
            ) : zoneId ? (
              <LiveZoneDetailsRoute zoneId={zoneId} zone={liveZone} scope={scope} />
            ) : (
              <LiveZonesPage scope={scope} capacity={zoneCapacity} />
            )
          )}
        </div>
      </main>
    </div>
  )
}
