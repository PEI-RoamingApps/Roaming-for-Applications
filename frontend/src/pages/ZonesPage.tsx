import { Icon } from '../components/Icon'
import { useMemo, useState } from 'react'
import { classifyZoneUtilization, countZoneInstances, isRunningInstance } from '../lib/aggregation'
import type { AvailabilityZone } from '../types/monitoring'

function UtilizationStatus({ zone }: { zone: AvailabilityZone }) {
  const severity = classifyZoneUtilization(zone.cpuUtilization, zone.memoryUtilization)
  const warning = severity !== 'Normal'
  return (
    <span className={`zone-status ${warning ? 'zone-status-warning' : ''}`}>
      <span aria-hidden="true">{warning ? '!' : '✓'}</span>
      {severity}
    </span>
  )
}

export function ZonesPage({ zones, hasProviderUsage }: {
  zones: AvailabilityZone[]
  hasProviderUsage: boolean
}) {
  const [search, setSearch] = useState('')
  const [lifecycle, setLifecycle] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [sort, setSort] = useState<'name' | 'severity'>('name')
  const cpuCapacity = zones.reduce((sum, zone) => sum + zone.cpu.allocatable, 0)
  const cpuAllocated = zones.reduce((sum, zone) => sum + zone.cpu.allocated, 0)
  const memoryCapacity = zones.reduce((sum, zone) => sum + zone.memory.allocatable, 0)
  const memoryAllocated = zones.reduce((sum, zone) => sum + zone.memory.allocated, 0)
  const cpuAvailable = zones.reduce((sum, zone) => sum + (zone.cpu.available ?? 0), 0)
  const memoryAvailable = zones.reduce((sum, zone) => sum + (zone.memory.available ?? 0), 0)
  const counts = countZoneInstances(zones)
  const visibleZones = useMemo(() => zones
    .filter(zone => zone.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter(zone => lifecycle === 'all' || zone.lifecycleState === lifecycle)
    .filter(zone => severity === 'all' || classifyZoneUtilization(zone.cpuUtilization, zone.memoryUtilization) === severity)
    .sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name)
      : ['Normal', 'Approaching capacity', 'High utilization'].indexOf(classifyZoneUtilization(b.cpuUtilization, b.memoryUtilization))
        - ['Normal', 'Approaching capacity', 'High utilization'].indexOf(classifyZoneUtilization(a.cpuUtilization, a.memoryUtilization))), [zones, search, lifecycle, severity, sort])

  function resetFilters() {
    setSearch('')
    setLifecycle('all')
    setSeverity('all')
    setSort('name')
  }

  return (
    <>
      <header aria-labelledby="zones-title">
        <h1 id="zones-title" className="text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]">Availability Zones</h1>
        <p className="mt-1.5 text-sm text-zinc-600">Monitor resource utilization and workloads across your infrastructure.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="badge-demo">Demo Data</span>
          <span className="text-xs text-zinc-600">Illustrative local infrastructure</span>
          {hasProviderUsage && <a href="#/zones/provider-usage" className="text-button">View provider usage snapshot</a>}
        </div>
      </header>

      <section className="mt-7" aria-labelledby="capacity-title">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="capacity-title" className="eyebrow-title">Infrastructure capacity summary</h2>
          <span className="text-xs text-zinc-600">Local zones only</span>
        </div>
        <div className="capacity-summary">
          {[
            { label: 'CPU capacity', value: `${cpuCapacity} vCPU`, detail: `${cpuAllocated} allocated · ${cpuAvailable} available`, icon: 'cpu' as const },
            { label: 'CPU allocation', value: `${cpuAllocated} vCPU`, detail: `${Math.round((cpuAllocated / cpuCapacity) * 100)}% allocated`, icon: 'cpu' as const },
            { label: 'Memory capacity', value: `${memoryCapacity} GiB`, detail: `${memoryAllocated} allocated · ${memoryAvailable} available`, icon: 'memory' as const },
            { label: 'Memory allocation', value: `${memoryAllocated} GiB`, detail: `${Math.round((memoryAllocated / memoryCapacity) * 100)}% allocated`, icon: 'memory' as const },
          ].map(metric => (
            <article className="capacity-item" key={metric.label}>
              <Icon name={metric.icon} className="size-5 text-zinc-400" />
              <div>
                <p className="text-xs font-medium text-zinc-600">{metric.label}</p>
                <p className="mt-1 text-2xl font-medium tracking-tight text-zinc-950">{metric.value}</p>
                <p className="mt-1 text-xs text-zinc-500">{metric.detail}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 pb-10" aria-labelledby="zones-grid-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="zones-grid-title" className="section-title">Local Availability Zones</h2>
            <p className="mt-1 text-sm text-zinc-600">{visibleZones.length} of {zones.length} zones · {counts.running} running instances · {counts.partner} hosted for partners.</p>
          </div>
        </div>
        <div className="zone-filters" aria-label="Availability Zone filters">
          <label>Search zones
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name" />
          </label>
          <label>Lifecycle state
            <select value={lifecycle} onChange={event => setLifecycle(event.target.value)}>
              <option value="all">All states</option>
              <option value="Active">Active</option>
              <option value="Standby">Standby</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </label>
          <label>Utilization severity
            <select value={severity} onChange={event => setSeverity(event.target.value)}>
              <option value="all">All severities</option>
              <option value="Normal">Normal</option>
              <option value="Approaching capacity">Approaching capacity</option>
              <option value="High utilization">High utilization</option>
            </select>
          </label>
          <label>Sort
            <select value={sort} onChange={event => setSort(event.target.value as 'name' | 'severity')}>
              <option value="name">Name</option>
              <option value="severity">Severity</option>
            </select>
          </label>
          <button type="button" className="text-button" onClick={resetFilters}>Reset filters</button>
        </div>
        {zones.length === 0 ? (
          <div className="empty-state">No Availability Zones found.</div>
        ) : visibleZones.length === 0 ? (
          <div className="empty-table">No Availability Zones match these filters.</div>
        ) : (
          <div className="zone-grid">
            {visibleZones.map(zone => (
              <article className="zone-card" key={zone.id} aria-labelledby={`${zone.id}-name`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 id={`${zone.id}-name`} className="text-lg font-medium tracking-tight text-zinc-950">{zone.name}</h3>
                    <p className="mt-1 text-xs text-zinc-600">Lifecycle: {zone.lifecycleState}</p>
                  </div>
                  <UtilizationStatus zone={zone} />
                </div>
                <div className="zone-metrics">
                  <div><span>CPU utilization</span><strong>{zone.cpuUtilization}%</strong></div>
                  <div><span>Memory utilization</span><strong>{zone.memoryUtilization}%</strong></div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-4">
                  <div><strong className="block text-xl font-medium text-zinc-950">{zone.workloads.filter(isRunningInstance).length}</strong><span className="text-xs text-zinc-600">Running instances</span></div>
                  <div className="text-right"><strong className="block text-sm font-medium text-zinc-900">{zone.workloads.filter(item => isRunningInstance(item) && item.origin === 'own').length} Own · {zone.workloads.filter(item => isRunningInstance(item) && item.origin === 'partner').length} Hosted</strong><span className="text-xs text-zinc-600">Partner-origin included</span></div>
                </div>
                <a href={`#/zones/${zone.id}`} className="zone-details-link" aria-label={`View details for ${zone.name}`}>
                  View Details <span aria-hidden="true">→</span>
                </a>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
