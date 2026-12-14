/** Wire contracts from OEG's domain/monitoring.py. The router omits unset defaults. */

/** Timezone-aware ISO 8601 timestamp as sent by OEG. */
export type MonitoringTimestamp = string

export type UsageStatus = 'available' | 'partial' | 'unavailable'
export type UsageDimension = 'zone' | 'operator'

type MetricMap<T> = Partial<Record<string, T>>

export interface MonitoringDomain {
  id: string
  name: string
  kind: string
  state: string
  metadata?: Record<string, unknown>
}

export interface MonitoringZone {
  id: string
  name: string
  state: string
  metadata: Record<string, unknown>
  domains?: MonitoringDomain[]
}

export interface MonitoringScope {
  provider_id: string
  ambiguous_provider: boolean
  zones: MonitoringZone[]
}

export interface MonitoringPartner {
  id: string
  name: string
  mcc_mnc: string
  status: 'pending' | 'active' | 'suspended' | 'decommissioned'
}

export interface OutgoingMonitoringInstance {
  service_instance_id: string
  service_specification_id: string
  app_provider_id: string
  partner_op_id: string
  zone_id: string
  state: 'creating' | 'active' | 'failed' | 'terminated'
  created_at: MonitoringTimestamp
  updated_at: MonitoringTimestamp
  terminated_at: MonitoringTimestamp | null
}

export interface FederationMonitoringInventory {
  provider_id: string
  partners: MonitoringPartner[]
  partners_complete: boolean
  outgoing: OutgoingMonitoringInstance[]
  outgoing_complete: boolean
  outgoing_conflicts: number
}

export interface MetricCoverage {
  expected_pods: number
  measured_pods: number
  complete_pods?: number | null
}

export interface MetricDetails {
  status: 'available' | 'incomplete' | 'unavailable'
  prometheus_sample_at?: MonitoringTimestamp | null
  reason?: string | null
}

export interface ResourceValues {
  observed_at?: MonitoringTimestamp | null
  evaluated_at?: MonitoringTimestamp | null
  window?: string | null
  network_rate_window?: string | null
  cpu_millicores?: number | null
  memory_bytes?: number | null
  ephemeral_storage_used_bytes?: number | null
  network_rx_bytes?: number | null
  network_tx_bytes?: number | null
  network_rx_bytes_per_second?: number | null
  network_tx_bytes_per_second?: number | null
  metric_details?: MetricMap<MetricDetails>
}

export interface PodUsage extends ResourceValues {
  name: string
  uid?: string | null
  node_name?: string | null
}

export interface WorkloadSample extends ResourceValues {
  namespace: string
  source: string
  status: UsageStatus
  reason?: string | null
  pod_count?: number | null
  metric_coverage?: MetricMap<MetricCoverage>
  pods?: PodUsage[]
}

export type WorkloadOrigin = 'local' | 'incoming_federated' | 'unknown'
export type WorkloadLifecycle =
  | 'creating'
  | 'active'
  | 'updating'
  | 'degraded'
  | 'failed'
  | 'terminating'
  | 'terminated'
  | 'unknown'

export interface MonitoredApplication {
  app_registration_id: string
  app_id: string
  name: string
}

export interface CurrentWorkloadInventory {
  service_specification_id: string
  service_specification_name: string
  service_specification_version: string
  service_instance_ref: string
  service_instance_state: WorkloadLifecycle
  capability_ref: string
  capability_state: WorkloadLifecycle
  app_provider_id: string
  origin: WorkloadOrigin
  federation_partner_ref?: string | null
  application?: MonitoredApplication | null
}

export interface CurrentWorkload {
  capability_instance_id: string
  service_instance_id: string
  zone_id: string
  control_path_ref: string | null
  external_id: string | null
  identity_verified?: boolean | null
  sample?: WorkloadSample | null
  reason?: string | null
  inventory?: CurrentWorkloadInventory | null
}

export interface ContributorCoverage {
  expected_workloads: number
  measured_workloads: number
  complete_workloads: number
}

export interface CurrentUsage {
  dimension: UsageDimension
  dimension_id: string
  status: UsageStatus
  reason?: string | null
  metrics: MetricMap<number>
  coverage: MetricMap<ContributorCoverage>
  workloads: CurrentWorkload[]
}

export type NodeConditionName = 'Ready' | 'MemoryPressure' | 'DiskPressure' | 'PIDPressure'

export interface NodeCondition {
  status: 'True' | 'False' | 'Unknown'
  last_transition_at?: MonitoringTimestamp | null
}

export interface NodeAllocationMetric {
  pod_spec_requests?: number | null
  configured_container_limit_sum?: number | null
  scheduled_pods: number
  accounted_pods: number
  unsupported_pods: number
  containers: number
  containers_with_limit: number
  invalid_container_limits: number
  pods_with_pod_limit: number
}

export interface NodeAllocation {
  source: 'kubernetes_pod_api'
  status: 'available' | 'unavailable'
  reason?: string | null
  observed_at?: MonitoringTimestamp | null
  completed_at?: MonitoringTimestamp | null
  cpu?: NodeAllocationMetric | null
  memory?: NodeAllocationMetric | null
}

export interface NodeUsage {
  name: string
  uid?: string | null
  source: string
  status: UsageStatus
  reason?: string | null
  observed_at?: MonitoringTimestamp | null
  evaluated_at?: MonitoringTimestamp | null
  window?: string | null
  cpu_millicores?: number | null
  memory_bytes?: number | null
  cpu_capacity_millicores?: number | null
  memory_capacity_bytes?: number | null
  cpu_allocatable_millicores?: number | null
  memory_allocatable_bytes?: number | null
  storage_mountpoint?: string | null
  storage_capacity_bytes?: number | null
  storage_used_bytes?: number | null
  storage_free_bytes?: number | null
  storage_available_bytes?: number | null
  metric_details?: MetricMap<MetricDetails>
  allocation?: NodeAllocation | null
  conditions?: Partial<Record<NodeConditionName, NodeCondition>>
}

export interface NodeUsageResponse {
  zone_id: string
  scope: 'control_path'
  control_path_refs: string[]
  control_path_ref?: string | null
  status: UsageStatus
  reason?: string | null
  nodes: NodeUsage[]
}

export type ZoneCapacityStatus = 'ok' | 'warning' | 'overloaded' | 'unknown'

export interface ResourceCapacity {
  total: number
  allocated: number
  available: number
}

/** SRM capacity of one zone: allocatable CPU and memory against what pod requests reserve. */
export interface ZoneCapacity {
  zone_id: string
  zone_ref: string
  zone_name: string
  status: ZoneCapacityStatus
  /** Larger of the CPU and memory allocated shares, as a fraction. */
  utilization: number
  /** Optional so an older SRM without a warning threshold still parses. */
  warning_threshold?: number | null
  overloaded_threshold: number
  cpu_millicores: ResourceCapacity
  /** Decimal megabytes (1 MB = 1,000,000 bytes). */
  memory_mb: ResourceCapacity
  nodes_reported: number
  nodes_counted: number
  complete: boolean
  reason?: string | null
  updated_at: MonitoringTimestamp
}

export interface ZoneCapacityOverview {
  zones: ZoneCapacity[]
}

export interface StatisticValues {
  min: number | null
  avg: number | null
  max: number | null
}

export interface MetricStatistics extends StatisticValues {
  expected_points: number
  measured_points: number
  complete_points: number
  incomplete_points: number
  unavailable_points: number
  coverage_ratio: number | null
  status: UsageStatus
  provisional: StatisticValues | null
}

export interface HistoricalSample {
  timestamp: MonitoringTimestamp
  source: string
  metrics: MetricMap<number>
  metric_details: MetricMap<MetricDetails>
  coverage: MetricMap<ContributorCoverage>
}

export interface HistoricalUsage {
  dimension: UsageDimension
  dimension_id: string
  start: MonitoringTimestamp
  end: MonitoringTimestamp
  step_seconds: number
  status: UsageStatus
  reason: string | null
  samples: HistoricalSample[]
  statistics: MetricMap<MetricStatistics>
}

export interface Difference {
  absolute: number | null
  percentage: number | null
}

export interface MetricDifferences {
  min: Difference
  avg: Difference
  max: Difference
}

export interface ComparisonPeriod {
  start: MonitoringTimestamp
  end: MonitoringTimestamp
  status: UsageStatus
  reason: string | null
  statistics: MetricMap<MetricStatistics>
}

export interface HistoricalComparison {
  dimension: UsageDimension
  dimension_id: string
  step_seconds: number
  baseline: ComparisonPeriod
  current: ComparisonPeriod
  changes: MetricMap<MetricDifferences>
}

export type HistoricalRangeParams = {
  start: MonitoringTimestamp
  end: MonitoringTimestamp
  /** Positive integer in seconds. OEG chooses the step when omitted. */
  step_seconds?: number
}

export type HistoricalComparisonParams = {
  baseline_start: MonitoringTimestamp
  baseline_end: MonitoringTimestamp
  current_start: MonitoringTimestamp
  current_end: MonitoringTimestamp
  /** Positive integer in seconds shared by both periods. */
  step_seconds?: number
}
