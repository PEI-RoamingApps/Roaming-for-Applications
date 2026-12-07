import { useMemo, useState } from 'react'
import { formatResource, resourceShare } from '../lib/metrics'
import type { OperatorSnapshot } from '../types/monitoring'
import { Icon } from './Icon'

type SortField = 'cpuVcpu' | 'memoryGib'

function UsageCell({ value, total, unit, color }: {
  value: number
  total: number
  unit: 'vCPU' | 'GiB'
  color: string
}) {
  const share = resourceShare(value, total)
  return (
    <div className="min-w-36">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-slate-800">{formatResource(value, unit)}</span>
        <span className="text-xs text-slate-600">{share}% of consumed</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden="true">
        <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: color }} />
      </div>
    </div>
  )
}

export function ApplicationsTable({ snapshot }: { snapshot: OperatorSnapshot }) {
  const [sort, setSort] = useState<{ key: SortField; direction: 'ascending' | 'descending' }>({ key: 'cpuVcpu', direction: 'descending' })
  const sorted = useMemo(() => [...snapshot.applications].sort((a, b) => (
    sort.direction === 'descending' ? b[sort.key] - a[sort.key] : a[sort.key] - b[sort.key]
  )), [snapshot.applications, sort])

  function changeSort(key: SortField) {
    setSort(current => ({ key, direction: current.key === key && current.direction === 'descending' ? 'ascending' : 'descending' }))
  }

  return (
    <section className="mt-8 pb-10" aria-labelledby="applications-title">
      <div className="mb-3">
        <h2 id="applications-title" className="section-title">Top Resource-Consuming Applications</h2>
        <p className="mt-1 text-sm text-zinc-600">Applications with the highest resource consumption on your infrastructure.</p>
      </div>
      <div className="table-shell" tabIndex={0} role="region" aria-label="Top applications table; scroll horizontally on narrow screens">
        <table className="data-table">
          <caption className="sr-only">Sample local resource usage, aggregated across local Availability Zones. Each percentage represents an application's share of total operator consumption, including applications not shown in this table.</caption>
          <thead><tr>
            <th scope="col">Application Name</th><th scope="col">Origin</th><th scope="col">Active Instances</th>
            <th scope="col" aria-sort={sort.key === 'cpuVcpu' ? sort.direction : 'none'}>
              <button type="button" className="sort-button" onClick={() => changeSort('cpuVcpu')}>
                CPU Consumption <span aria-hidden="true">{sort.key === 'cpuVcpu' ? (sort.direction === 'descending' ? '↓' : '↑') : '↕'}</span>
              </button>
            </th>
            <th scope="col" aria-sort={sort.key === 'memoryGib' ? sort.direction : 'none'}>
              <button type="button" className="sort-button" onClick={() => changeSort('memoryGib')}>
                Memory Consumption <span aria-hidden="true">{sort.key === 'memoryGib' ? (sort.direction === 'descending' ? '↓' : '↑') : '↕'}</span>
              </button>
            </th>
          </tr></thead>
          <tbody>{sorted.map(row => (
            <tr key={row.id}>
              <th scope="row"><span className="flex items-center gap-3"><span className="app-glyph"><Icon name="apps" className="size-4" /></span><span className="font-medium text-zinc-900">{row.name}</span></span></th>
              <td><span className={row.origin === 'own' ? 'origin-own' : 'origin-partner'}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{row.origin === 'own' ? 'Own application' : 'Federation partner'}
              </span></td>
              <td><span className="font-medium text-slate-800">{row.instances}</span><span className="ml-1 text-slate-600">local</span></td>
              <td><UsageCell value={row.cpuVcpu} total={snapshot.totalConsumedCpuVcpu} unit="vCPU" color="#315be8" /></td>
              <td><UsageCell value={row.memoryGib} total={snapshot.totalConsumedMemoryGib} unit="GiB" color="#7769b4" /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-600">Values represent workloads on {snapshot.operatorName}'s infrastructure only. Partner-hosted remote instances are excluded. The table shows the five largest applications, not every workload.</p>
    </section>
  )
}
