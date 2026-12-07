/** Shares are relative to the operator's entire measured workload consumption. */
export function resourceShare(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)))
}

export function formatResource(value: number, unit: 'vCPU' | 'GiB'): string {
  return `${new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(value)} ${unit}`
}
