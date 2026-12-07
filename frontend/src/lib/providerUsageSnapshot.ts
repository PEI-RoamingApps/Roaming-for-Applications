export interface ProviderUsageReading {
  kind: 'Node' | 'Pod'
  name: string
  cpuMillicores: number | null
  memoryBytes: number | null
}

function isMeasurement(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)
}

function isReading(value: unknown): value is ProviderUsageReading {
  if (typeof value !== 'object' || value === null) return false
  const row = value as Record<string, unknown>
  return (
    (row.kind === 'Node' || row.kind === 'Pod') &&
    typeof row.name === 'string' && row.name.trim().length > 0 &&
    isMeasurement(row.cpuMillicores) && isMeasurement(row.memoryBytes)
  )
}

export function parseProviderUsageSnapshot(raw: string | undefined): ProviderUsageReading[] | null {
  if (!raw) return null
  try {
    const rows: unknown = JSON.parse(raw)
    return Array.isArray(rows) && rows.length > 0 && rows.every(isReading) ? rows : null
  } catch {
    return null
  }
}
