import type { AvailabilityZone, OperatorSnapshot, TimeRange, UtilizationSeries } from '../types/monitoring'
import { countZoneInstances, isRunningInstance, sumZoneResources } from '../lib/aggregation'


export const demoSeries: Record<TimeRange, UtilizationSeries> = {
  '15m': { cpu: [51, 54, 53, 58, 62, 61, 64], memory: [65, 66, 67, 68, 68, 70, 71], labels: ['09:15', '09:18', '09:21', '09:24', '09:27', '09:30', 'Now'] },
  '1h': { cpu: [44, 48, 55, 52, 59, 67, 61, 64], memory: [60, 61, 64, 65, 66, 69, 70, 71], labels: ['08:30', '08:40', '08:50', '09:00', '09:10', '09:20', '09:30', 'Now'] },
  '24h': { cpu: [38, 42, 40, 46, 52, 49, 58, 62, 57, 69, 66, 64], memory: [52, 54, 56, 55, 59, 63, 66, 65, 68, 70, 69, 71], labels: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00', 'Now'] },
  '7d': { cpu: [48, 54, 59, 52, 68, 61, 64], memory: [61, 64, 66, 63, 69, 70, 71], labels: ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today'] },
}

export const demoZones: AvailabilityZone[] = [
  {
    id: 'lisbon-01',
    name: 'Lisbon-01',
    lifecycleState: 'Active',
    zoneType: 'Local',
    resourceDomains: ['compute.eu-west-1', 'storage.eu-west-1'],
    infrastructure: 'Edge region rack cluster LIS-A',
    cpu: { allocatable: 48, allocated: 38, usage: 34, reserved: 4.5, available: 10, reservedIncludedInAllocated: true, unit: 'vCPU' },
    memory: { allocatable: 192, allocated: 110, usage: 105, reserved: 16, available: 82, reservedIncludedInAllocated: true, unit: 'GiB' },
    cpuUtilization: 71,
    memoryUtilization: 55,
    runningInstances: 8,
    ownInstances: 5,
    hostedPartnerInstances: 3,
    utilizationStatus: 'Approaching capacity',
    series: {
      '15m': { cpu: [59, 61, 66, 68, 70, 71, 71], memory: [44, 47, 50, 52, 53, 54, 55], labels: ['09:15', '09:18', '09:21', '09:24', '09:27', '09:30', 'Now'] },
      '1h': { cpu: [52, 55, 58, 60, 59, 62, 64, 64], memory: [41, 42, 44, 45, 46, 47, 48, 48], labels: ['08:30', '08:40', '08:50', '09:00', '09:10', '09:20', '09:30', 'Now'] },
      '24h': { cpu: [49, 53, 58, 55, 61, 63, 60, 66, 62, 64, 65, 64], memory: [39, 41, 43, 42, 45, 46, 47, 49, 48, 50, 49, 48], labels: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00', 'Now'] },
      '7d': { cpu: [55, 58, 61, 59, 67, 66, 64], memory: [43, 44, 46, 45, 49, 50, 48], labels: ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today'] },
    },
    workloads: [
      { id: 'app-video-lis-01', name: 'Video Processing', origin: 'own', cpuUsage: 7.8, memoryUsageGib: 24.2, status: 'Running' },
      { id: 'app-edge-lis-02', name: 'Edge Analytics', origin: 'own', cpuUsage: 5.4, memoryUsageGib: 18.6, status: 'Running' },
      { id: 'app-data-lis-03', name: 'Data Processing API', origin: 'own', cpuUsage: 4.1, memoryUsageGib: 12.4, status: 'Running' },
      { id: 'app-image-lis-07', name: 'Image Recognition', origin: 'own', cpuUsage: 2.2, memoryUsageGib: 7.6, status: 'Running' },
      { id: 'app-video-lis-08', name: 'Video Processing', origin: 'own', cpuUsage: 1.1, memoryUsageGib: 5.4, status: 'Running' },
      { id: 'partner-wl-lis-04', name: 'Partner workload PRT-184', origin: 'partner', originOperatorId: 'Partner B', cpuUsage: 6.2, memoryUsageGib: 16.8, status: 'Running', developerId: 'DEV-ALPHA', kubernetesClusterId: 'lisbon-local-k8s', kubernetesNodeId: 'lis-k8s-node-01' },
      { id: 'partner-wl-lis-05', name: 'Partner workload PRT-229', origin: 'partner', originOperatorId: 'Partner B', cpuUsage: 4.6, memoryUsageGib: 11.9, status: 'Degraded', developerId: 'DEV-BETA' },
      { id: 'partner-wl-lis-06', name: 'Partner workload PRT-301', origin: 'partner', originOperatorId: 'Partner C', cpuUsage: 2.6, memoryUsageGib: 8.1, status: 'Running', developerId: 'DEV-ALPHA' },
    ],
    kubernetes: [{
      id: 'lisbon-local-k8s',
      clusterName: 'lisbon-local-k8s',
      nodes: [
        { id: 'lis-k8s-node-01', cpuUtilization: 68, memoryUtilization: 49, cpuUsage: 16.3, memoryUsageGib: 94, cpuAllocatable: 24, memoryAllocatableGib: 192, workloadIds: ['app-video-lis-01', 'partner-wl-lis-04'] },
        { id: 'lis-k8s-node-02', cpuUtilization: 74, memoryUtilization: 57, cpuUsage: 17.7, memoryUsageGib: 110, cpuAllocatable: 24, memoryAllocatableGib: 192, workloadIds: ['app-edge-lis-02', 'app-data-lis-03'] },
      ],
      associatedWorkloads: ['app-video-lis-01', 'app-edge-lis-02', 'app-data-lis-03', 'partner-wl-lis-04'],
    }],
  },
  {
    id: 'porto-01',
    name: 'Porto-01',
    lifecycleState: 'Active',
    zoneType: 'Local',
    resourceDomains: ['compute.eu-west-2', 'storage.eu-west-2'],
    infrastructure: 'Edge region rack cluster PRT-A',
    cpu: { allocatable: 32, allocated: 26, usage: 29.3, reserved: 2.8, available: 6, reservedIncludedInAllocated: true, unit: 'vCPU' },
    memory: { allocatable: 128, allocated: 88, usage: 83.5, reserved: 12, available: 40, reservedIncludedInAllocated: true, unit: 'GiB' },
    cpuUtilization: 92,
    memoryUtilization: 65,
    runningInstances: 10,
    ownInstances: 6,
    hostedPartnerInstances: 4,
    utilizationStatus: 'High utilization',
    series: {
      '15m': { cpu: [82, 84, 86, 88, 90, 91, 92], memory: [58, 60, 61, 62, 64, 65, 65], labels: ['09:15', '09:18', '09:21', '09:24', '09:27', '09:30', 'Now'] },
      '1h': { cpu: [63, 66, 65, 68, 70, 71, 72, 72], memory: [44, 45, 46, 46, 47, 48, 48, 48], labels: ['08:30', '08:40', '08:50', '09:00', '09:10', '09:20', '09:30', 'Now'] },
      '24h': { cpu: [58, 60, 64, 62, 68, 70, 69, 74, 72, 71, 73, 72], memory: [40, 42, 43, 44, 45, 46, 47, 50, 49, 48, 49, 48], labels: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00', 'Now'] },
      '7d': { cpu: [61, 64, 66, 65, 69, 71, 72], memory: [42, 43, 44, 45, 46, 47, 48], labels: ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today'] },
    },
    workloads: [
      { id: 'app-ai-prt-01', name: 'AI Inference Service', origin: 'own', cpuUsage: 8.2, memoryUsageGib: 20.4, status: 'Running' },
      { id: 'app-image-prt-02', name: 'Image Recognition', origin: 'own', cpuUsage: 5.8, memoryUsageGib: 14.2, status: 'Running' },
      { id: 'app-edge-prt-05', name: 'Edge Analytics', origin: 'own', cpuUsage: 2.8, memoryUsageGib: 7.6, status: 'Running' },
      { id: 'app-data-prt-06', name: 'Data Processing API', origin: 'own', cpuUsage: 1.7, memoryUsageGib: 5.4, status: 'Running' },
      { id: 'partner-wl-prt-03', name: 'Partner workload MAD-117', origin: 'partner', originOperatorId: 'Partner B', cpuUsage: 5.5, memoryUsageGib: 13.7, status: 'Running' },
      { id: 'partner-wl-prt-04', name: 'Partner workload MAD-118', origin: 'partner', originOperatorId: 'Partner C', cpuUsage: 3.5, memoryUsageGib: 13.1, status: 'Running' },
      { id: 'app-edge-prt-07', name: 'Edge Analytics', origin: 'own', cpuUsage: 0.6, memoryUsageGib: 3.2, status: 'Running' },
      { id: 'app-data-prt-08', name: 'Data Processing API', origin: 'own', cpuUsage: 0.5, memoryUsageGib: 2.8, status: 'Running' },
      { id: 'partner-wl-prt-09', name: 'Partner workload MAD-119', origin: 'partner', originOperatorId: 'Partner B', cpuUsage: 0.4, memoryUsageGib: 1.9, status: 'Running' },
      { id: 'partner-wl-prt-10', name: 'Partner workload MAD-120', origin: 'partner', originOperatorId: 'Partner C', cpuUsage: 0.3, memoryUsageGib: 1.2, status: 'Running' },
    ],
    kubernetes: [],
  },
  {
    id: 'faro-01',
    name: 'Faro-01',
    lifecycleState: 'Standby',
    zoneType: 'Local',
    resourceDomains: ['compute.eu-south-1'],
    infrastructure: 'Regional edge rack FAR-A',
    cpu: { allocatable: 24, allocated: 14, usage: 13.7, reserved: null, available: 10, reservedIncludedInAllocated: true, unit: 'vCPU' },
    memory: { allocatable: 96, allocated: 55, usage: 40.8, reserved: null, available: 41, reservedIncludedInAllocated: true, unit: 'GiB' },
    cpuUtilization: 52,
    memoryUtilization: 42,
    runningInstances: 8,
    ownInstances: 7,
    hostedPartnerInstances: 1,
    utilizationStatus: 'Normal',
    series: {
      '15m': { cpu: [48, 50, 52, 54, 55, 56, 57], memory: [40, 41, 41, 42, 42, 42, 42], labels: ['09:15', '09:18', '09:21', '09:24', '09:27', '09:30', 'Now'] },
      '1h': { cpu: [43, 45, 47, 49, 48, 51, 52, 52], memory: [38, 39, 40, 40, 41, 42, 42, 42], labels: ['08:30', '08:40', '08:50', '09:00', '09:10', '09:20', '09:30', 'Now'] },
      '24h': { cpu: [40, 42, 44, 43, 47, 49, 48, 53, 51, 52, 53, 52], memory: [35, 36, 38, 37, 39, 40, 41, 43, 42, 43, 42, 42], labels: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '00:00', '02:00', '04:00', '06:00', 'Now'] },
      '7d': { cpu: [45, 47, 49, 48, 51, 50, 52], memory: [37, 38, 39, 40, 41, 42, 42], labels: ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Today'] },
    },
    workloads: [
      { id: 'app-edge-far-01', name: 'Edge Analytics', origin: 'own', cpuUsage: 4.8, memoryUsageGib: 15.2, status: 'Running' },
      { id: 'app-data-far-02', name: 'Data Processing API', origin: 'own', cpuUsage: 3.9, memoryUsageGib: 9.8, status: 'Running' },
      { id: 'app-video-far-04', name: 'Video Processing', origin: 'own', cpuUsage: 0.9, memoryUsageGib: 4.3, status: 'Stopping' },
      { id: 'partner-wl-far-03', name: 'Partner workload BCN-064', origin: 'partner', originOperatorId: 'Partner C', cpuUsage: 3.8, memoryUsageGib: 15.3, status: 'Running' },
      { id: 'app-edge-far-05', name: 'Edge Analytics', origin: 'own', cpuUsage: 0.2, memoryUsageGib: 0.1, status: 'Running' },
      { id: 'app-data-far-06', name: 'Data Processing API', origin: 'own', cpuUsage: 0.2, memoryUsageGib: 0.1, status: 'Running' },
      { id: 'app-image-far-07', name: 'Image Recognition', origin: 'own', cpuUsage: 0.2, memoryUsageGib: 0.1, status: 'Running' },
      { id: 'app-video-far-08', name: 'Video Processing', origin: 'own', cpuUsage: 0.2, memoryUsageGib: 0.1, status: 'Running' },
      { id: 'app-ai-far-09', name: 'AI Inference Service', origin: 'own', cpuUsage: 0.2, memoryUsageGib: 0.1, status: 'Running' },
    ],
    kubernetes: [],
  },
]

const workloadGroups = new Map<string, {
  id: string
  name: string
  origin: 'own' | 'partner'
  instances: number
  cpuVcpu: number
  memoryGib: number
}>()

demoZones.forEach(zone => zone.workloads.filter(isRunningInstance).forEach(workload => {
  const key = workload.name
  const current = workloadGroups.get(key) ?? {
    id: `app-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: key,
    origin: workload.origin,
    instances: 0,
    cpuVcpu: 0,
    memoryGib: 0,
  }
  current.instances += 1
  current.cpuVcpu += workload.cpuUsage
  current.memoryGib += workload.memoryUsageGib
  if (workload.origin === 'partner') current.origin = 'partner'
  workloadGroups.set(key, current)
}))

const instanceCounts = countZoneInstances(demoZones)
const resourceTotals = sumZoneResources(demoZones)

/** Derived from zone workload records; fixed totals are not maintained separately. */
export const demoSnapshot: OperatorSnapshot = {
  operatorName: 'Operator A',
  activeApplications: workloadGroups.size,
  instancesRunningHere: instanceCounts.running,
  hostedForPartners: instanceCounts.partner,
  runningAtPartners: 6,
  connectedPartners: 3,
  totalConsumedCpuVcpu: Number(resourceTotals.cpu.toFixed(1)),
  totalConsumedMemoryGib: Number(resourceTotals.memory.toFixed(1)),
  applications: [...workloadGroups.values()].sort((a, b) => b.cpuVcpu - a.cpuVcpu),
}
