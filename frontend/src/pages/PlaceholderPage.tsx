import { Icon, type IconName } from '../components/Icon'
import type { Route } from '../components/Sidebar'

const sections: Record<Exclude<Route, 'overview' | 'zones'>, { name: string; icon: IconName; message: string }> = {
  federation: { name: 'Federation', icon: 'federation', message: 'Federation management is not integrated with the live dashboard yet.' },
  history: { name: 'History', icon: 'history', message: 'Operation history is not integrated with the live dashboard yet.' },
  settings: { name: 'Settings', icon: 'settings', message: 'Settings and account management are not integrated with the live dashboard yet.' },
}

export function PlaceholderPage({ route }: { route: Exclude<Route, 'overview' | 'zones'> }) {
  const section = sections[route]
  return (
    <section className="empty-state" aria-labelledby="placeholder-title">
      <span className="grid size-12 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon name={section.icon} className="size-6" /></span>
      <h1 id="placeholder-title" className="mt-5 text-2xl font-semibold tracking-tight">{section.name}</h1>
      <p className="mt-2 max-w-md text-slate-600">{section.message}</p>
      <a href="#/overview" className="primary-button mt-6">Return to Overview</a>
    </section>
  )
}
