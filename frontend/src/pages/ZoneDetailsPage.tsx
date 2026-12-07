import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { ResourceCharts } from '../components/ResourceCharts'
import type { AvailabilityZone, ResourceMetric, ServiceInstance } from '../types/monitoring'
import { aggregateByOrigin, classifyZoneUtilization } from '../lib/aggregation'

function formatMetric(metric: ResourceMetric) {
  return {
    allocatable: `${metric.allocatable} ${metric.unit}`,
    allocated: `${metric.allocated} ${metric.unit}`,
    usage: metric.usage == null ? 'Data unavailable' : `${metric.usage} ${metric.unit}`,
    reserved: metric.reserved == null ? 'Data unavailable' : `${metric.reserved} ${metric.unit}`,
    available: metric.available == null ? 'Data unavailable' : `${metric.available} ${metric.unit}`,
  }
}

function ResourceMonitor({ zone }: { zone: AvailabilityZone }) {
  const resources = [
    { label: 'CPU', metric: zone.cpu },
    { label: 'Memory', metric: zone.memory },
  ]
  return (
    <section className="mt-8" aria-labelledby="monitoring-title">
      <h2 id="monitoring-title" className="section-title">Resource Monitoring</h2>
      <div className="resource-monitor-grid">
        {resources.map(({ label, metric }) => {
          const values = formatMetric(metric)
          return (
            <article className="resource-monitor-card" key={label}>
              <h3 className="text-sm font-medium text-zinc-700">{label}</h3>
              <dl className="resource-monitor-list">
                <div><dt>Total / allocatable</dt><dd>{values.allocatable}</dd></div>
                <div><dt>Allocated / requested</dt><dd>{values.allocated}</dd></div>
                <div><dt>Actual usage</dt><dd>{values.usage}</dd></div>
                <div><dt>Reserved</dt><dd>{values.reserved}</dd></div>
                <div><dt>Available for allocation</dt><dd>{values.available}</dd></div>
              </dl>
            </article>
          )
        })}
      </div>
    </section>
  )
}

type SortField = 'name' | 'cpuUsage' | 'memoryUsageGib' | 'status'

export function ZoneDetailsPage({ zone }: { zone: AvailabilityZone }) {
  const [application, setApplication] = useState('all')
  const [origin, setOrigin] = useState<'all' | 'own' | 'partner'>('all')
  const [status, setStatus] = useState('all')
  const [partner, setPartner] = useState('all')
  const [developer, setDeveloper] = useState('all')
  const [selectedWorkload, setSelectedWorkload] = useState<ServiceInstance | null>(null)
  const [sort, setSort] = useState<{ key: SortField; direction: 'ascending' | 'descending' }>({ key: 'cpuUsage', direction: 'descending' })

  const applicationNames = useMemo(() => [...new Set(zone.workloads.map(workload => workload.name))], [zone.workloads])
  const statuses = useMemo(() => [...new Set(zone.workloads.map(workload => workload.status))], [zone.workloads])
  const partnerNames = useMemo(() => [...new Set(zone.workloads.map(workload => workload.originOperatorId).filter((value): value is string => Boolean(value)))], [zone.workloads])
  const developerIds = useMemo(() => [...new Set(zone.workloads.map(workload => workload.developerId).filter((value): value is string => Boolean(value)))], [zone.workloads])
  const visible = useMemo(() => zone.workloads
    .filter(workload => application === 'all' || workload.name === application)
    .filter(workload => origin === 'all' || workload.origin === origin)
    .filter(workload => status === 'all' || workload.status === status)
    .filter(workload => partner === 'all' || workload.originOperatorId === partner)
    .filter(workload => developer === 'all' || workload.developerId === developer)
    .sort((a, b) => {
      const left = a[sort.key]
      const right = b[sort.key]
      const comparison = typeof left === 'string' && typeof right === 'string'
        ? left.localeCompare(right)
        : Number(left) - Number(right)
      return sort.direction === 'ascending' ? comparison : -comparison
    }), [zone.workloads, application, origin, status, partner, developer, sort])

  function changeSort(key: SortField) {
    setSort(current => ({ key, direction: current.key === key && current.direction === 'descending' ? 'ascending' : 'descending' }))
  }

  function resetFilters() {
    setApplication('all')
    setOrigin('all')
    setStatus('all')
    setPartner('all')
    setDeveloper('all')
  }

  const closeButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!selectedWorkload) return
    closeButtonRef.current?.focus()
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedWorkload(null)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [selectedWorkload])

  return (
    <>
      <header aria-labelledby="zone-details-title">
        <a href="#/zones" className="text-button mb-4">← Back to Availability Zones</a>
        <h1 id="zone-details-title" className="text-[2rem] font-medium leading-tight tracking-[-0.045em] text-zinc-950 sm:text-[2.5rem]">{zone.name}</h1>
        <p className="mt-1.5 text-sm text-zinc-600">Zone details and illustrative utilization for the selected local infrastructure.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="badge-demo">Demo Data</span>
          <span className={`zone-status ${classifyZoneUtilization(zone.cpuUtilization, zone.memoryUtilization) === 'Normal' ? '' : 'zone-status-warning'}`}>
            {classifyZoneUtilization(zone.cpuUtilization, zone.memoryUtilization) === 'Normal' ? '✓ ' : '! '}
            {classifyZoneUtilization(zone.cpuUtilization, zone.memoryUtilization)}
          </span>
        </div>
      </header>

      <section className="mt-7" aria-labelledby="zone-information-title">
        <h2 id="zone-information-title" className="section-title">Zone Information</h2>
        <dl className="zone-information">
          <div><dt>Zone name</dt><dd>{zone.name}</dd></div>
          <div><dt>Zone ID</dt><dd>{zone.id}</dd></div>
          <div><dt>Lifecycle state</dt><dd>{zone.lifecycleState}</dd></div>
          <div><dt>Type</dt><dd>{zone.zoneType}</dd></div>
          <div><dt>Resource domains</dt><dd>{zone.resourceDomains.join(', ')}</dd></div>
          <div><dt>Associated infrastructure</dt><dd>{zone.infrastructure ?? 'Data unavailable'}</dd></div>
        </dl>
      </section>

      <ResourceMonitor zone={zone} />

      <ResourceCharts
        series={zone.series}
        title="Historical Resource Utilization"
        description={`Illustrative CPU and memory usage for ${zone.name}.`}
        idPrefix="zone-history"
      />

      <section className="mt-8" aria-labelledby="origin-consumption-title">
        <h2 id="origin-consumption-title" className="section-title">Resource Consumption by Origin</h2>
        <p className="mt-1 text-sm text-zinc-600">Running workloads executing on this operator's infrastructure.</p>
        <div className="table-shell mt-3 origin-table-shell" tabIndex={0} role="region" aria-label="Resource consumption by origin">
          <table className="data-table origin-table">
            <caption className="sr-only">CPU and memory consumption grouped by workload origin</caption>
            <thead><tr><th scope="col">Originating operator</th><th scope="col">Instances</th><th scope="col">CPU</th><th scope="col">Memory</th></tr></thead>
            <tbody>{aggregateByOrigin(zone.workloads).map(row => (
              <tr key={row.origin}><th scope="row">{row.origin}</th><td>{row.instances}</td><td>{row.cpu.toFixed(1)} vCPU</td><td>{row.memory.toFixed(1)} GiB</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="workloads-title">
        <div className="mb-3">
          <h2 id="workloads-title" className="section-title">Running Workloads</h2>
          <p className="mt-1 text-sm text-zinc-600">Workloads executing in {zone.name}. Partner-origin workloads are included in actual consumption.</p>
        </div>
        <div className="workload-filters" aria-label="Workload filters">
          <label>Application
            <select value={application} onChange={event => setApplication(event.target.value)}>
              <option value="all">All applications</option>
              {applicationNames.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>Origin
            <select value={origin} onChange={event => setOrigin(event.target.value as 'all' | 'own' | 'partner')}>
              <option value="all">All origins</option>
              <option value="own">Own</option>
              <option value="partner">Hosted for Partner</option>
            </select>
          </label>
          <label>Status
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="all">All statuses</option>
              {statuses.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          {partnerNames.length > 0 && (
            <label>Originating partner
              <select value={partner} onChange={event => setPartner(event.target.value)}>
                <option value="all">All partners</option>
                {partnerNames.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          )}
          {developerIds.length > 0 && (
            <label>Developer
              <select value={developer} onChange={event => setDeveloper(event.target.value)}>
                <option value="all">All developers</option>
                {developerIds.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="text-button" onClick={resetFilters}>Reset filters</button>
        </div>
        {visible.length === 0 ? (
          <div className="empty-table">No running workloads match these filters.</div>
        ) : (
          <div className="table-shell" tabIndex={0} role="region" aria-label="Running workloads table; scroll horizontally on narrow screens">
            <table className="data-table workload-table">
              <caption className="sr-only">Running workloads and resource usage in {zone.name}</caption>
              <thead><tr>
                <th scope="col" aria-sort={sort.key === 'name' ? sort.direction : 'none'}><button type="button" className="sort-button" onClick={() => changeSort('name')}>Application / workload</button></th>
                <th scope="col">Instance ID</th>
                <th scope="col">Origin</th>
                <th scope="col" aria-sort={sort.key === 'cpuUsage' ? sort.direction : 'none'}><button type="button" className="sort-button" onClick={() => changeSort('cpuUsage')}>CPU usage {sort.key === 'cpuUsage' ? (sort.direction === 'descending' ? '↓' : '↑') : '↕'}</button></th>
                <th scope="col" aria-sort={sort.key === 'memoryUsageGib' ? sort.direction : 'none'}><button type="button" className="sort-button" onClick={() => changeSort('memoryUsageGib')}>Memory usage {sort.key === 'memoryUsageGib' ? (sort.direction === 'descending' ? '↓' : '↑') : '↕'}</button></th>
                <th scope="col" aria-sort={sort.key === 'status' ? sort.direction : 'none'}><button type="button" className="sort-button" onClick={() => changeSort('status')}>Status</button></th>
              </tr>
              </thead>
              <tbody>{visible.map((workload: ServiceInstance) => (
                <tr key={workload.id}>
                  <th scope="row"><button type="button" className="workload-name-button" onClick={() => setSelectedWorkload(workload)} aria-label={`View details for ${workload.name}, instance ${workload.id}`}><span className="flex items-center gap-3"><span className="app-glyph"><Icon name="apps" className="size-4" /></span>{workload.name}</span></button></th>
                  <td><code className="instance-id">{workload.id}</code></td>
                  <td><span className={workload.origin === 'own' ? 'origin-own' : 'origin-partner'}>{workload.origin === 'own' ? 'Own' : 'Hosted for Partner'}</span></td>
                  <td>{workload.cpuUsage} vCPU</td>
                  <td>{workload.memoryUsageGib} GiB</td>
                  <td><span className={`instance-status status-${workload.status.toLowerCase()}`}>{workload.status}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {selectedWorkload && (
        <div className="workload-dialog-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setSelectedWorkload(null)
        }}>
          <section className="workload-dialog" role="dialog" aria-modal="true" aria-labelledby="workload-dialog-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow-title">Workload details</p>
                <h2 id="workload-dialog-title" className="mt-2 text-xl font-medium text-zinc-950">{selectedWorkload.name}</h2>
              </div>
              <button ref={closeButtonRef} type="button" className="icon-button" onClick={() => setSelectedWorkload(null)} aria-label="Close workload details">×</button>
            </div>
            <dl className="workload-detail-list">
              <div><dt>Instance ID</dt><dd><code>{selectedWorkload.id}</code></dd></div>
              <div><dt>Availability Zone</dt><dd>{zone.name}</dd></div>
              <div><dt>Originating operator</dt><dd>{selectedWorkload.origin === 'own' ? 'Current Operator' : selectedWorkload.originOperatorId ?? 'Unknown origin'}</dd></div>
              <div><dt>Status</dt><dd>{selectedWorkload.status}</dd></div>
              <div><dt>CPU consumption</dt><dd>{selectedWorkload.cpuUsage} vCPU</dd></div>
              <div><dt>Memory consumption</dt><dd>{selectedWorkload.memoryUsageGib} GiB</dd></div>
              <div><dt>Kubernetes cluster</dt><dd>{selectedWorkload.kubernetesClusterId ?? 'Data unavailable'}</dd></div>
              <div><dt>Kubernetes node</dt><dd>{selectedWorkload.kubernetesNodeId ?? 'Data unavailable'}</dd></div>
            </dl>
          </section>
        </div>
      )}

      <section className="mt-8 pb-10" aria-labelledby="kubernetes-title">
        <details className="kubernetes-disclosure">
          <summary>
            <span><strong id="kubernetes-title" className="block text-sm font-medium text-zinc-900">Kubernetes Infrastructure</strong><small className="mt-1 block text-xs text-zinc-600">Optional technical mapping</small></span>
            <Icon name="chevron" className="size-4 text-zinc-500" />
          </summary>
          <div className="kubernetes-content">
            {zone.kubernetes.length > 0 ? (
              zone.kubernetes.map(cluster => (
                <article key={cluster.id} className="cluster-card">
                  <p className="text-sm text-zinc-700"><strong>Cluster:</strong> {cluster.clusterName}</p>
                  <div className="node-grid">
                    {cluster.nodes.length > 0 ? cluster.nodes.map(node => (
                      <article key={node.id} className="node-card">
                        <h3 className="text-sm font-medium text-zinc-900">{node.id}</h3>
                        <p className="mt-2 text-xs text-zinc-600">CPU utilization: <strong className="text-zinc-800">{node.cpuUtilization == null ? 'Data unavailable' : `${node.cpuUtilization}%`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Memory utilization: <strong className="text-zinc-800">{node.memoryUtilization == null ? 'Data unavailable' : `${node.memoryUtilization}%`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Actual CPU: <strong>{node.cpuUsage == null ? 'Data unavailable' : `${node.cpuUsage} vCPU`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Actual memory: <strong>{node.memoryUsageGib == null ? 'Data unavailable' : `${node.memoryUsageGib} GiB`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Allocatable CPU: <strong>{node.cpuAllocatable == null ? 'Data unavailable' : `${node.cpuAllocatable} vCPU`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Allocatable memory: <strong>{node.memoryAllocatableGib == null ? 'Data unavailable' : `${node.memoryAllocatableGib} GiB`}</strong></p>
                        <p className="mt-1 text-xs text-zinc-600">Relevant workload count: <strong>{node.workloadIds.length}</strong></p>
                      </article>
                    )) : <p className="text-sm text-zinc-600">Node information unavailable.</p>}
                  </div>
                  <p className="mt-4 text-xs text-zinc-600"><strong>Associated workloads:</strong> {cluster.associatedWorkloads.length ? cluster.associatedWorkloads.join(', ') : 'Data unavailable'}</p>
                </article>
              ))
            ) : (
              <p className="text-sm text-zinc-600">Kubernetes infrastructure information unavailable. This zone has no confirmed cluster mapping in the demo data.</p>
            )}
          </div>
        </details>
      </section>
    </>
  )
}
