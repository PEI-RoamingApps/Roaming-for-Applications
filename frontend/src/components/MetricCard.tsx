interface Metric {
  title: string
  value: number | string
  note?: string
}

export function MetricCard({ metric, featured = false }: { metric: Metric; featured?: boolean }) {
  return (
    <article className={featured ? 'overview-kpi overview-kpi-featured' : 'overview-kpi'}>
      <h3 className="metric-title">{metric.title}</h3>
      <p className={`metric-value${metric.value === 'Unavailable' ? ' metric-unavailable' : ''}`}>{metric.value}</p>
      {metric.note && <p className="metric-note">{metric.note}</p>}
    </article>
  )
}
