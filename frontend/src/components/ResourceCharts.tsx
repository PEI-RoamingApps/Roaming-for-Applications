import { useState } from 'react'
import { Icon } from './Icon'
import type { TimeRange, UtilizationSeries } from '../types/monitoring'

const ranges: TimeRange[] = ['15m', '1h', '24h', '7d']

function LineChart({ title, data, labels, color, id }: {
  title: string
  data: number[]
  labels: string[]
  color: string
  id: string
}) {
  // Plot in a fixed viewBox so SVG scales cleanly to different device widths.
  const position = (index: number, value: number) => ({
    x: 36 + (index * 424) / Math.max(1, data.length - 1),
    y: 12 + ((100 - Math.max(0, Math.min(100, value))) * 1.08),
  })
  const points = data.map((value, index) => {
    const { x, y } = position(index, value)
    return `${x},${y}`
  }).join(' ')
  const current = data.at(-1)
  const visibleLabels = [...new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1])]

  return (
    <article className="chart-card" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id={`${id}-heading`} className="text-sm font-medium text-zinc-600">{title}</h3>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-[2.25rem] font-medium leading-none tracking-[-0.055em] text-zinc-950">{current == null ? '—' : `${current}%`}</span>
            <span className="text-xs text-zinc-600">latest sample</span>
          </p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-zinc-600">
          <span className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />Local infrastructure
        </span>
      </div>
      <div className="mt-3 overflow-hidden">
        <svg className="w-full" viewBox="0 0 480 154" role="img" aria-labelledby={`${id}-title ${id}-desc`}>
          <title id={`${id}-title`}>{title} over time</title>
          <desc id={`${id}-desc`}>Sampled percentage utilization from 0 to 100 percent. Exact values are available in the data table below.</desc>
          {[12, 66, 120].map(y => <line key={y} x1="36" x2="460" y1={y} y2={y} stroke="#e8e8e8" />)}
          <text x="3" y="16" className="chart-label">100%</text>
          <text x="10" y="70" className="chart-label">50%</text>
          <text x="17" y="124" className="chart-label">0%</text>
          <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((value, index) => {
            const { x, y } = position(index, value)
            return <circle key={index} cx={x} cy={y} r={index === data.length - 1 ? 3.5 : 1.75} fill="white" stroke={color} strokeWidth={index === data.length - 1 ? 2 : 1.5} />
          })}
          {visibleLabels.map(index => {
            const { x } = position(index, 0)
            const anchor = index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle'
            return <text key={index} x={x} y="149" textAnchor={anchor} className="chart-label">{labels[index]}</text>
          })}
        </svg>
      </div>
    </article>
  )
}

export function ResourceCharts({ series, title = 'Infrastructure Resource Usage', description = 'Local workloads, including incoming federated instances. Remote workloads are excluded.', idPrefix = 'resource' }: {
  series: Record<TimeRange, UtilizationSeries>
  title?: string
  description?: string
  idPrefix?: string
}) {
  const [range, setRange] = useState<TimeRange>('24h')
  const [showData, setShowData] = useState(false)
  const selected = series[range]

  return (
    <section className="mt-8" aria-labelledby={`${idPrefix}-title`}>
      <div className="mb-3 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 id={`${idPrefix}-title`} className="section-title">{title}</h2>
          <p className="mt-1 text-sm text-zinc-600">{description}</p>
        </div>
        <fieldset>
          <legend className="sr-only">Chart time range</legend>
          <div className="range-control">
            {ranges.map(item => (
              <button key={item} type="button" onClick={() => setRange(item)}
                className={range === item ? 'range-active' : ''} aria-pressed={range === item}>
                {item}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="chart-grid">
        <LineChart title="CPU Utilization" data={selected.cpu} labels={selected.labels} color="#315be8" id="cpu" />
        <LineChart title="Memory Utilization" data={selected.memory} labels={selected.labels} color="#7769b4" id="memory" />
      </div>
      <div className="mt-3">
        <button type="button" className="text-button" onClick={() => setShowData(value => !value)}
          aria-expanded={showData} aria-controls="chart-data-table">
          {showData ? 'Hide' : 'View'} underlying chart data
          <Icon name="chevron" className={`size-4 transition-transform ${showData ? 'rotate-90' : ''}`} />
        </button>
        <div id="chart-data-table" hidden={!showData} className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          <table className="data-table compact-table">
            <caption className="sr-only">CPU and memory sample values for the selected {range} range</caption>
            <thead><tr><th scope="col">Time</th><th scope="col">CPU utilization</th><th scope="col">Memory utilization</th></tr></thead>
            <tbody>{selected.labels.map((label, index) => (
              <tr key={`${label}-${index}`}><th scope="row">{label}</th><td>{selected.cpu[index]}%</td><td>{selected.memory[index]}%</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
