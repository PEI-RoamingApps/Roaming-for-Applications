import { describe, expect, it } from 'vitest'
import type { AvailabilityZone, ServiceInstance } from '../types/monitoring'
import {
  aggregateByOrigin,
  classifyZoneUtilization,
  countZoneInstances,
  isRunningInstance,
  percentage,
  remainingCapacity,
  sumZoneResources,
} from './aggregation'

function workload(overrides: Partial<ServiceInstance>): ServiceInstance {
  return {
    id: 'instance-1',
    name: 'Demo workload',
    origin: 'own',
    cpuUsage: 2,
    memoryUsageGib: 4,
    status: 'Running',
    ...overrides,
  }
}

function zone(workloads: ServiceInstance[]): AvailabilityZone {
  return {
    id: 'zone-1',
    name: 'Demo-01',
    lifecycleState: 'Active',
    zoneType: 'Local',
    resourceDomains: [],
    cpu: { allocatable: 10, allocated: 8, usage: 6, reserved: 2, available: 2, reservedIncludedInAllocated: true, unit: 'vCPU' },
    memory: { allocatable: 20, allocated: 16, usage: 12, reserved: 4, available: 4, reservedIncludedInAllocated: true, unit: 'GiB' },
    cpuUtilization: 60,
    memoryUtilization: 60,
    runningInstances: workloads.filter(isRunningInstance).length,
    ownInstances: workloads.filter(item => isRunningInstance(item) && item.origin === 'own').length,
    hostedPartnerInstances: workloads.filter(item => isRunningInstance(item) && item.origin === 'partner').length,
    utilizationStatus: 'Normal',
    series: {
      '15m': { labels: [], cpu: [], memory: [] },
      '1h': { labels: [], cpu: [], memory: [] },
      '24h': { labels: [], cpu: [], memory: [] },
      '7d': { labels: [], cpu: [], memory: [] },
    },
    workloads,
    kubernetes: [],
  }
}

it('running instance counts and local totals use Running and Degraded states', () => {
  const workloads = [
    workload({ id: 'own', origin: 'own', status: 'Running' }),
    workload({ id: 'partner', origin: 'partner', originOperatorId: 'Partner B', status: 'Degraded' }),
    workload({ id: 'starting', status: 'Starting' }),
  ]
  const counts = countZoneInstances([zone(workloads)])
  expect(counts).toEqual({ running: 2, own: 1, partner: 1 })
})

it('incoming partner workloads contribute while starting workloads do not', () => {
  const totals = sumZoneResources([zone([
    workload({ origin: 'partner', cpuUsage: 3, memoryUsageGib: 7 }),
    workload({ status: 'Stopping', cpuUsage: 50, memoryUsageGib: 50 }),
  ])])
  expect(totals).toEqual({ cpu: 3, memory: 7 })
})

it('percentages handle missing and zero denominators', () => {
  expect(percentage(null, 10)).toBeNull()
  expect(percentage(5, 0)).toBeNull()
  expect(percentage(5, 10)).toBe(50)
})

it('explicit availability avoids capacity and reservation double counting', () => {
  expect(remainingCapacity(10, 8, 2, 2, true)).toBe(2)
  expect(remainingCapacity(10, 8, 2, null, false)).toBe(0)
})

it('origin aggregation calculates instance and resource totals', () => {
  const rows = aggregateByOrigin([
    workload({ origin: 'own', cpuUsage: 2, memoryUsageGib: 4 }),
    workload({ id: 'partner', origin: 'partner', originOperatorId: 'Partner B', cpuUsage: 1, memoryUsageGib: 3 }),
  ])
  expect(rows[0].origin).toBe('Current Operator')
  expect(rows[1].origin).toBe('Partner B')
  expect(rows.reduce((sum, row) => sum + row.instances, 0)).toBe(2)
})

it('utilization warning thresholds are consistent and distinct from lifecycle state', () => {
  expect(classifyZoneUtilization(69, 50)).toBe('Normal')
  expect(classifyZoneUtilization(70, 50)).toBe('Approaching capacity')
  expect(classifyZoneUtilization(50, 85)).toBe('High utilization')
})
