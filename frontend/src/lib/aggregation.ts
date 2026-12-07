import type { AvailabilityZone, ServiceInstance } from '../types/monitoring'

export type ZoneSeverity = 'Normal' | 'Approaching capacity' | 'High utilization'

export const UTILIZATION_THRESHOLDS = {
  approaching: 70,
  high: 85,
} as const

export function percentage(value: number | null, denominator: number | null): number | null {
  if (value == null || denominator == null || !Number.isFinite(value) || !Number.isFinite(denominator) || denominator <= 0) return null
  return Math.max(0, Math.min(100, Math.round((value / denominator) * 100)))
}

export function classifyZoneUtilization(cpu: number | null, memory: number | null): ZoneSeverity {
  const values = [cpu, memory].filter((value): value is number => value != null)
  if (values.length === 0) return 'Normal'
  const maximum = Math.max(...values)
  if (maximum >= UTILIZATION_THRESHOLDS.high) return 'High utilization'
  if (maximum >= UTILIZATION_THRESHOLDS.approaching) return 'Approaching capacity'
  return 'Normal'
}

export function isRunningInstance(workload: ServiceInstance): boolean {
  return workload.status === 'Running' || workload.status === 'Degraded'
}

export function countZoneInstances(zones: AvailabilityZone[]) {
  return zones.reduce((total, zone) => {
    const running = zone.workloads.filter(isRunningInstance)
    total.running += running.length
    total.own += running.filter(workload => workload.origin === 'own').length
    total.partner += running.filter(workload => workload.origin === 'partner').length
    return total
  }, { running: 0, own: 0, partner: 0 })
}

export function sumZoneResources(zones: AvailabilityZone[]) {
  return zones.reduce((total, zone) => {
    const runningWorkloads = zone.workloads.filter(isRunningInstance)
    total.cpu += runningWorkloads.reduce((sum, workload) => sum + workload.cpuUsage, 0)
    total.memory += runningWorkloads.reduce((sum, workload) => sum + workload.memoryUsageGib, 0)
    return total
  }, { cpu: 0, memory: 0 })
}

export function aggregateByOrigin(workloads: ServiceInstance[]) {
  const groups = new Map<string, { origin: string; instances: number; cpu: number; memory: number }>()
  workloads.filter(isRunningInstance).forEach(workload => {
    const origin = workload.origin === 'own'
      ? 'Current Operator'
      : workload.originOperatorId || 'Unknown origin'
    const current = groups.get(origin) ?? { origin, instances: 0, cpu: 0, memory: 0 }
    current.instances += 1
    current.cpu += workload.cpuUsage
    current.memory += workload.memoryUsageGib
    groups.set(origin, current)
  })
  return [...groups.values()].sort((a, b) => b.cpu - a.cpu)
}

export function remainingCapacity(
  allocatable: number | null,
  allocated: number | null,
  reserved: number | null,
  available?: number | null,
  reservedIncludedInAllocated = true,
): number | null {
  if (available != null) return available
  if (allocatable == null || allocated == null) return null
  const reservationDemand = reserved == null || reservedIncludedInAllocated ? 0 : reserved
  return Math.max(0, allocatable - allocated - reservationDemand)
}
