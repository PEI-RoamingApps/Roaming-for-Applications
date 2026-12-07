import { BrandMark, Icon, type IconName } from './Icon'

export type Route = 'overview' | 'zones' | 'federation' | 'history' | 'settings'

const sections: { route: Route; label: string; icon: IconName }[] = [
  { route: 'overview', label: 'Overview', icon: 'activity' },
  { route: 'zones', label: 'Zones', icon: 'zones' },
  { route: 'federation', label: 'Federation', icon: 'federation' },
  { route: 'history', label: 'History', icon: 'history' },
]

export function Sidebar({ route, expanded, onToggle, operatorName, userName }: {
  route: Route
  expanded: boolean
  onToggle: () => void
  operatorName: string
  userName: string
}) {
  const initials = operatorName.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()

  return (
    <aside className="sidebar" aria-label="Application sidebar">
      <a href="#/overview" className="rail-brand" aria-label="OpenOP — go to Overview">
        <BrandMark />
        <span className="rail-label brand-text"><strong>OpenOP</strong><small>Control Center</small></span>
      </a>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-8">
        <p className="rail-label mb-4 px-3 text-xs font-medium uppercase tracking-[.13em] text-zinc-500">Workspace</p>
        <ul className="space-y-1.5">
          {sections.map(item => (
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
          aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
          aria-expanded={expanded} title={expanded ? 'Collapse navigation' : 'Expand navigation'}>
          <Icon name="panel" className="size-5 shrink-0" />
          <span className="rail-label">{expanded ? 'Collapse menu' : 'Expand menu'}</span>
        </button>
        <a href="#/settings" className={`nav-item ${route === 'settings' ? 'nav-item-active' : ''}`}
          aria-current={route === 'settings' ? 'page' : undefined} aria-label="Settings" title="Settings">
          <Icon name="settings" className="size-5 shrink-0" /><span className="rail-label">Settings</span>
        </a>
        <details className="profile-details mt-3">
          <summary className="profile-entry" aria-label={`${operatorName} profile information`} title={operatorName}>
            <span className="avatar" aria-hidden="true">{initials}</span>
            <span className="rail-label ml-3 min-w-0 text-left"><strong className="block truncate text-sm font-medium text-zinc-900">{operatorName}</strong><small className="block text-xs text-zinc-600">Signed in as {userName}</small></span>
          </summary>
          <div className="profile-popover">
            <strong className="block text-sm">{operatorName}</strong>
            <p className="mt-1 text-sm text-zinc-600">Provider identity is reported by the monitoring scope. Signed in as {userName}.</p>
          </div>
        </details>
      </div>
    </aside>
  )
}
