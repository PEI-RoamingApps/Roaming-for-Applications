import { Icon, type IconName } from './Icon'

interface Metric {
  title: string
  value: number | string
  icon: IconName
  note: string
  info?: string
}

function InfoDisclosure({ text, title }: { text: string; title: string }) {
  return (
    <details className="info-disclosure">
      <summary className="icon-button" aria-label={`About ${title}`} title={`About ${title}`}>
        <Icon name="info" className="size-4" />
      </summary>
      <span className="info-content">{text}</span>
    </details>
  )
}

export function MetricCard({ metric, featured = false }: { metric: Metric; featured?: boolean }) {
  return (
    <article className={featured ? 'metric-featured' : 'metric-card'}>
      <span className="metric-icon"><Icon name={metric.icon} className="size-5" /></span>
      <div className="flex items-center gap-1 pr-7">
        <h3 className="metric-title">{metric.title}</h3>
        {metric.info && <InfoDisclosure text={metric.info} title={metric.title} />}
      </div>
      <p className="metric-value">{metric.value}</p>
      <p className="metric-note">{metric.note}</p>
    </article>
  )
}
