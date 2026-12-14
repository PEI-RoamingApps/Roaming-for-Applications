import type {
  CurrentUsage,
  FederationMonitoringInventory,
  HistoricalComparison,
  HistoricalComparisonParams,
  HistoricalRangeParams,
  HistoricalUsage,
  MonitoringScope,
  NodeUsageResponse,
  ZoneCapacityOverview,
} from '../types/monitoringApi'

const BASE_URL = '/api/oeg/platform/v1/monitoring'
const OPERATOR_USAGE_PATH = '/operator/resource-usage'

export interface MonitoringRequestOptions {
  signal?: AbortSignal
}

export interface NodeUsageRequestOptions extends MonitoringRequestOptions {
  control_path_ref?: string
}

export class MonitoringApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly correlator: string | null
  readonly body: unknown

  constructor(response: Response, body: unknown) {
    const fields = typeof body === 'object' && body !== null ? body : {}
    const message = 'message' in fields && typeof fields.message === 'string' ? fields.message : ''
    const detail = 'detail' in fields && typeof fields.detail === 'string' ? fields.detail : ''
    super(message || detail || `Monitoring request failed (HTTP ${response.status})`)
    this.name = 'MonitoringApiError'
    this.status = response.status
    this.code = 'code' in fields && typeof fields.code === 'string' ? fields.code : undefined
    this.correlator = response.headers.get('x-correlator')
    this.body = body
  }
}

function zonePath(zoneId: string): string {
  if (!zoneId || zoneId === '.' || zoneId === '..') {
    throw new TypeError('Expected a zone ID path segment')
  }
  return `/zones/${encodeURIComponent(zoneId)}`
}

async function get<ResponseBody>(
  path: string,
  options?: MonitoringRequestOptions,
  params?: Record<string, string | number | undefined>,
): Promise<ResponseBody> {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params ?? {})) {
    if (value !== undefined) search.set(name, String(value))
  }
  const query = search.toString()
  const { signal } = options ?? {}
  const response = await fetch(`${BASE_URL}${path}${query ? `?${query}` : ''}`, {
    method: 'GET',
    mode: 'same-origin',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })

  if (!response.ok) {
    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      // Proxy errors can have empty or non-JSON bodies. Keep cancellation as a fetch error.
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    }
    throw new MonitoringApiError(response, body)
  }

  return (await response.json()) as ResponseBody
}

export const monitoringApi = {
  listZones(options?: MonitoringRequestOptions): Promise<MonitoringScope> {
    return get('/zones', options)
  },

  getFederationInventory(options?: MonitoringRequestOptions): Promise<FederationMonitoringInventory> {
    return get('/federation', options)
  },

  listZoneCapacity(options?: MonitoringRequestOptions): Promise<ZoneCapacityOverview> {
    return get('/zones/capacity', options)
  },

  async getZoneResourceUsage(
    zoneId: string,
    options?: MonitoringRequestOptions,
  ): Promise<CurrentUsage> {
    return get(`${zonePath(zoneId)}/resource-usage`, options)
  },

  async getZoneNodeResourceUsage(
    zoneId: string,
    options?: NodeUsageRequestOptions,
  ): Promise<NodeUsageResponse> {
    return get(`${zonePath(zoneId)}/node-resource-usage`, options, {
      control_path_ref: options?.control_path_ref,
    })
  },

  async getZoneResourceUsageHistory(
    zoneId: string,
    params: HistoricalRangeParams,
    options?: MonitoringRequestOptions,
  ): Promise<HistoricalUsage> {
    return get(`${zonePath(zoneId)}/resource-usage/history`, options, params)
  },

  async compareZoneResourceUsageHistory(
    zoneId: string,
    params: HistoricalComparisonParams,
    options?: MonitoringRequestOptions,
  ): Promise<HistoricalComparison> {
    return get(`${zonePath(zoneId)}/resource-usage/history/comparison`, options, params)
  },

  getOperatorResourceUsage(options?: MonitoringRequestOptions): Promise<CurrentUsage> {
    return get(OPERATOR_USAGE_PATH, options)
  },

  getOperatorResourceUsageHistory(
    params: HistoricalRangeParams,
    options?: MonitoringRequestOptions,
  ): Promise<HistoricalUsage> {
    return get(`${OPERATOR_USAGE_PATH}/history`, options, params)
  },

  compareOperatorResourceUsageHistory(
    params: HistoricalComparisonParams,
    options?: MonitoringRequestOptions,
  ): Promise<HistoricalComparison> {
    return get(`${OPERATOR_USAGE_PATH}/history/comparison`, options, params)
  },
}
