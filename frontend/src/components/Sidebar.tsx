import { BrandMark, Icon, type IconName } from './Icon'

export type Route = 'overview' | 'zones' | 'federation' | 'alerts' | 'history' | 'applications'

const sections: { route: Route; label: string; icon: IconName }[] = [
  { route: 'overview', label: 'Overview', icon: 'activity' },
  { route: 'zones', label: 'Zones', icon: 'zones' },
  { route: 'federation', label: 'Federation', icon: 'federation' },
  { route: 'alerts', label: 'Alerts', icon: 'bell' },
  { route: 'history', label: 'History', icon: 'history' },
  { route: 'applications', label: 'Applications', icon: 'apps' },
]

export function Sidebar({ route, routes, expanded, onToggle, operatorName, userName }: {
  route: Route
  /** The pages this user's roles open, the first being the home page. */
  routes: Route[]
  expanded: boolean
  onToggle: () => void
  /** Null for a developer, who has no operator of their own. */
  operatorName: string | null
  userName: string
}) {
  const name = operatorName ?? userName
  const initials = name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()

  return (
    <aside className="sidebar" aria-label="Application sidebar">
      <a href={`#/${routes[0]}`} className="rail-brand" aria-label={`OpenOP — go to ${sections.find(item => item.route === routes[0])?.label}`}>
        <BrandMark />
        <span className="rail-label brand-text"><strong>OpenOP</strong><small>Control Center</small></span>
      </a>

      <nav id="primary-navigation" aria-label="Primary navigation" className="rail-nav">
        <ul>
          {sections.filter(item => routes.includes(item.route)).map(item => (
            <li key={item.route}>
              <a href={`#/${item.route}`} className={`nav-item ${route === item.route ? 'nav-item-active' : ''}`}
                aria-current={route === item.route ? 'page' : undefined} aria-label={item.label} title={item.label}>
                <Icon name={item.icon} className="size-5 shrink-0" />
                <span className="rail-label">{item.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="sidebar-footer border-t border-zinc-200 p-3">
        <button className="nav-item" type="button" onClick={onToggle}
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'} aria-controls="primary-navigation"
          aria-expanded={expanded} title={expanded ? 'Collapse navigation' : 'Expand navigation'}>
          <Icon name="panel" className="size-5 shrink-0" />
          <span className="rail-label">{expanded ? 'Collapse menu' : 'Expand menu'}</span>
        </button>
        <details className="profile-details mt-3">
          <summary className="profile-entry" aria-label={`${name} profile information`} title={name}>
            <span className="avatar" aria-hidden="true">{initials}</span>
            <span className="rail-label ml-3 min-w-0 text-left"><strong className="block truncate text-sm font-medium text-zinc-900">{name}</strong><small className="block text-xs text-zinc-600">{operatorName === null ? 'Developer' : `Signed in as ${userName}`}</small></span>
          </summary>
          <div className="profile-popover">
            <strong className="block text-sm wrap-anywhere">{name}</strong>
            <p className="mt-1 text-sm text-zinc-600">{operatorName === null ? 'Signed in as an application developer.' : `Provider identity is reported by the monitoring scope. Signed in as ${userName}.`}</p>
          </div>
        </details>
      </div>
    </aside>
  )
}
