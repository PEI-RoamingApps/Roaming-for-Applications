import { ApplicationsTable } from '../components/ApplicationsTable'
import { Icon } from '../components/Icon'
import { MetricCard } from '../components/MetricCard'
import { ResourceCharts } from '../components/ResourceCharts'
import { demoSeries, demoSnapshot } from '../data/demoData'

export function OverviewPage() {
  const metrics = [
    { title: 'Active Applications', value: demoSnapshot.activeApplications, icon: 'apps' as const, note: 'Your applications with active instances' },
    { title: 'Instances Running Here', value: demoSnapshot.instancesRunningHere, icon: 'server' as const, note: 'All workloads on your infrastructure' },
    { title: 'Hosted for Partners', value: demoSnapshot.hostedForPartners, icon: 'federation' as const, note: 'Incoming federated workloads', info: 'Partner-origin instances running on this operator. Already included in Instances Running Here.' },
    { title: 'Running at Partners', value: demoSnapshot.runningAtPartners, icon: 'network' as const, note: 'Your workloads on partner infrastructure', info: 'Your instances executing remotely. They do not consume your local CPU or memory.' },
    { title: 'Connected Partners', value: demoSnapshot.connectedPartners, icon: 'activity' as const, note: 'Federation links in this demo' },
  ]

  return (
    <>
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start" aria-labelledby="page-title">
        <div>
          <h1 id="page-title" className="text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]">Infrastructure Overview</h1>
          <p className="mt-1.5 text-sm text-zinc-600">Monitor infrastructure performance, resource consumption, and federated activity.</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="badge-demo">Demo Data</span>
            <span className="text-xs text-zinc-600">Illustrative environment</span>
            <span className="hidden text-zinc-300 sm:inline" aria-hidden="true">·</span>
            <span className="flex items-center gap-1.5 text-xs text-zinc-600"><Icon name="clock" className="size-3.5" />Static sample snapshot</span>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:pt-1">
          <span className="flex min-h-11 items-center gap-2 px-3" title="Simulated status — no live health check is connected">
            <span className="size-2 rounded-full bg-emerald-600" aria-hidden="true" />
            <span className="text-xs font-medium text-zinc-700">Demo · Operational</span>
          </span>
          <details className="notification-details relative">
            <summary className="utility-button" aria-label="Notifications" title="Notifications"><Icon name="bell" className="size-5" /></summary>
            <div className="notifications-popover">
              <strong className="block text-sm">Notifications</strong>
              <p className="mt-2 text-sm text-zinc-600">No live notifications are available in demo mode.</p>
            </div>
          </details>
        </div>
      </header>

      <section className="mt-6" aria-labelledby="statistics-title">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="statistics-title" className="eyebrow-title">Infrastructure statistics</h2>
          <span className="text-xs text-zinc-600">{demoSnapshot.operatorName} scope</span>
        </div>
        <div className="metric-layout">
          <MetricCard metric={metrics[1]} featured />
          <div className="metric-secondary">
            {metrics.filter((_, index) => index !== 1).map(metric => <MetricCard key={metric.title} metric={metric} />)}
          </div>
        </div>
      </section>

      <ResourceCharts series={demoSeries} />
      <ApplicationsTable snapshot={demoSnapshot} />
    </>
  )
}
