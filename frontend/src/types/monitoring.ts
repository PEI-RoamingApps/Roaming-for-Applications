/** UI contract for the monitoring page. API adapters can implement this shape later. */
export type TimeRange = '15m' | '1h' | '24h' | '7d'

export interface UtilizationSeries {
  labels: string[]
  cpu: number[]
  memory: number[]
}

export interface ApplicationUsage {
  id: string
  name: string
  origin: 'own' | 'partner'
  instances: number
  cpuVcpu: number
  memoryGib: number
}

export interface OperatorSnapshot {
  operatorName: string
  activeApplications: number
  instancesRunningHere: number
  hostedForPartners: number
  runningAtPartners: number
  connectedPartners: number
  /** Total consumption across ALL workloads on this operator, not just the top five. */
  totalConsumedCpuVcpu: number
  totalConsumedMemoryGib: number
  applications: ApplicationUsage[]
}

export interface ResourceMetric {
  allocatable: number
  allocated: number
  usage: number | null
  reserved: number | null
  /** True only when reserved resources are not already included in allocated resources. */
  reservedIncludedInAllocated?: boolean
  /** Explicitly available for new allocations. Null when scheduling availability is unknown. */
  available: number | null
  unit: 'vCPU' | 'GiB'
}

export interface KubernetesNode {
  id: string
  cpuUtilization: number | null
  memoryUtilization: number | null
  cpuUsage: number | null
  memoryUsageGib: number | null
  cpuAllocatable: number | null
  memoryAllocatableGib: number | null
  workloadIds: string[]
}

export interface KubernetesInfrastructure {
  id: string
  clusterName: string
  nodes: KubernetesNode[]
  associatedWorkloads: string[]
}

export interface ServiceInstance {
  id: string
  name: string
  origin: 'own' | 'partner'
  /** Authorized internal identifier for federated origin; never a backend contract assumption. */
  originOperatorId?: string
  /** Optional authorized provider/developer identifier. */
  developerId?: string
  cpuUsage: number
  memoryUsageGib: number
  status: 'Running' | 'Starting' | 'Degraded' | 'Stopping'
  kubernetesClusterId?: string
  kubernetesNodeId?: string
}

export interface AvailabilityZone {
  id: string
  name: string
  lifecycleState: 'Active' | 'Standby' | 'Maintenance'
  zoneType: 'Local'
  resourceDomains: string[]
  infrastructure?: string
  cpu: ResourceMetric
  memory: ResourceMetric
  cpuUtilization: number
  memoryUtilization: number
  runningInstances: number
  ownInstances: number
  hostedPartnerInstances: number
  utilizationStatus: 'Normal' | 'Approaching capacity' | 'High utilization'
  series: Record<TimeRange, UtilizationSeries>
  workloads: ServiceInstance[]
  kubernetes: KubernetesInfrastructure[]
}
