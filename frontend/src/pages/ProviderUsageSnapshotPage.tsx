import type { ProviderUsageReading } from '../lib/providerUsageSnapshot'

const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })

function formatMeasurement(value: number | null, divisor = 1) {
  return value === null ? 'Unavailable' : numberFormat.format(value / divisor)
}

export function ProviderUsageSnapshotPage({ readings }: { readings: ProviderUsageReading[] }) {
  return (
    <section aria-labelledby="provider-usage-title">
      <a href="#/zones" className="text-button">← Availability Zones</a>
      <h1 id="provider-usage-title" className="mt-3 text-[2rem] font-medium tracking-tight text-zinc-950">
        Provider usage snapshot
      </h1>
      <p className="mt-2 text-sm text-zinc-600">
        Captured from the provider VM’s Kubelet Summary API. Pod readings are from <code>oop-apps</code>.
      </p>
      <div className="table-shell mt-6" tabIndex={0} role="region" aria-label="Captured provider usage">
        <table className="data-table min-w-[24rem]">
          <caption className="sr-only">CPU and memory readings from the provider VM</caption>
          <thead>
            <tr>
              <th scope="col">Resource</th>
              <th scope="col">CPU (millicores)</th>
              <th scope="col">Memory working set (MiB)</th>
            </tr>
          </thead>
          <tbody>
            {readings.map(reading => (
              <tr key={`${reading.kind}:${reading.name}`}>
                <th scope="row">
                  <span className="block font-medium text-zinc-950">{reading.name}</span>
                  <span className="text-xs text-zinc-600">{reading.kind}</span>
                </th>
                <td className="tabular-nums">{formatMeasurement(reading.cpuMillicores)}</td>
                <td className="tabular-nums">{formatMeasurement(reading.memoryBytes, 1024 ** 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
