import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CurrentUsage,
  HistoricalComparison,
  HistoricalUsage,
  MetricStatistics,
  MonitoringScope,
  NodeUsageResponse,
} from '../types/monitoringApi'
import { MonitoringApiError, monitoringApi } from './monitoringApi'

const base = '/api/oeg/platform/v1/monitoring'
const zone = '9b829776-ba2a-41c5-853a-796a4a0fee14'
const start = '2026-01-02T00:00:00.123456+01:00'
const end = '2026-01-02T00:02:00.123456+01:00'
const range = { start, end, step_seconds: 60 }
const periods = {
  baseline_start: '2026-01-01T00:00:00Z',
  baseline_end: '2026-01-01T00:02:00Z',
  current_start: start,
  current_end: end,
  step_seconds: 60,
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => vi.unstubAllGlobals())

describe('monitoring API requests', () => {
  it.each([
    ['/zones', () => monitoringApi.listZones(), {}],
    [`/zones/${zone}/resource-usage`, () => monitoringApi.getZoneResourceUsage(zone), {}],
    [
      `/zones/${zone}/node-resource-usage`,
      () => monitoringApi.getZoneNodeResourceUsage(zone, { control_path_ref: 'k8s/east +&' }),
      { control_path_ref: 'k8s/east +&' },
    ],
    [
      `/zones/${zone}/resource-usage/history`,
      () => monitoringApi.getZoneResourceUsageHistory(zone, range),
      { start, end, step_seconds: '60' },
    ],
    [
      `/zones/${zone}/resource-usage/history/comparison`,
      () => monitoringApi.compareZoneResourceUsageHistory(zone, periods),
      { ...periods, step_seconds: '60' },
    ],
    ['/operator/resource-usage', () => monitoringApi.getOperatorResourceUsage(), {}],
    [
      '/operator/resource-usage/history',
      () => monitoringApi.getOperatorResourceUsageHistory(range),
      { start, end, step_seconds: '60' },
    ],
    [
      '/operator/resource-usage/history/comparison',
      () => monitoringApi.compareOperatorResourceUsageHistory(periods),
      { ...periods, step_seconds: '60' },
    ],
  ] as const)('builds a same-origin GET to %s', async (path, request, query) => {
    fetchMock.mockResolvedValueOnce(Response.json({}))

    await request()

    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, options] = fetchMock.mock.calls[0]
    const [pathname, search] = String(url).split('?', 2)
    expect(pathname).toBe(`${base}${path}`)
    expect(Object.fromEntries(new URLSearchParams(search))).toEqual(query)
    expect(options).toMatchObject({
      method: 'GET',
      mode: 'same-origin',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    expect(new Headers(options?.headers).has('Authorization')).toBe(false)
  })

  it('encodes a zone ID as a single segment and omits the optional node filter', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}))

    await monitoringApi.getZoneNodeResourceUsage('zone/a b?#')

    expect(fetchMock.mock.calls[0][0]).toBe(`${base}/zones/zone%2Fa%20b%3F%23/node-resource-usage`)
  })

  it.each(['', '.', '..'])(
    'rejects a zone ID that would change the request path (%j)',
    async (id) => {
      await expect(monitoringApi.getZoneResourceUsage(id)).rejects.toBeInstanceOf(TypeError)
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it('lets OEG choose the step when it is omitted from the range or periods', async () => {
    fetchMock.mockImplementation(async () => Response.json({}))

    await monitoringApi.getOperatorResourceUsageHistory({ start, end })
    await monitoringApi.compareOperatorResourceUsageHistory({
      ...periods,
      step_seconds: undefined,
    })

    const [history, comparison] = fetchMock.mock.calls.map(
      ([url]) => new URLSearchParams(String(url).split('?', 2)[1]),
    )
    expect(Object.fromEntries(history)).toEqual({ start, end })
    expect(comparison.has('step_seconds')).toBe(false)
  })
})

describe('monitoring API errors', () => {
  it.each([
    [400, 'INVALID_ARGUMENT', 'end must not precede start'],
    [401, 'UNAUTHENTICATED', 'Missing bearer token'],
    [403, 'PERMISSION_DENIED', 'Caller is missing the required role: operator'],
    [404, 'NOT_FOUND', 'Local monitoring zone not found'],
    [409, 'CONFLICT', 'Local monitoring provider identity is ambiguous'],
    [503, 'UNAVAILABLE', 'SRM monitoring returned invalid data'],
  ])(
    'preserves the OEG error payload and correlation ID for HTTP %i',
    async (status, code, message) => {
      const body = { status, code, message }
      fetchMock.mockResolvedValueOnce(
        Response.json(body, { status, headers: { 'x-correlator': 'corr-1' } }),
      )

      const request = monitoringApi.listZones()
      await expect(request).rejects.toBeInstanceOf(MonitoringApiError)
      await expect(request).rejects.toMatchObject({
        status,
        code,
        message,
        correlator: 'corr-1',
        body,
      })
    },
  )

  it('preserves a 422 validation response with structured detail', async () => {
    const body = {
      detail: [{ loc: ['query', 'step_seconds'], msg: 'Input should be greater than 0' }],
    }
    fetchMock.mockResolvedValueOnce(Response.json(body, { status: 422 }))

    await expect(monitoringApi.getOperatorResourceUsageHistory(range)).rejects.toMatchObject({
      name: 'MonitoringApiError',
      status: 422,
      message: 'Monitoring request failed (HTTP 422)',
      body,
    })
  })

  it.each([
    [502, '<h1>Bad Gateway</h1>'],
    [503, '{'],
    [504, null],
  ] as const)(
    'keeps HTTP %i when the proxy returns an unreadable JSON body',
    async (status, body) => {
      fetchMock.mockResolvedValueOnce(new Response(body, { status }))

      await expect(monitoringApi.listZones()).rejects.toMatchObject({
        name: 'MonitoringApiError',
        status,
        message: `Monitoring request failed (HTTP ${status})`,
        body: undefined,
      })
    },
  )

  it('propagates fetch failures without assigning an HTTP status', async () => {
    const error = new TypeError('Failed to fetch')
    fetchMock.mockRejectedValueOnce(error)

    await expect(monitoringApi.listZones()).rejects.toBe(error)
  })

  it('propagates invalid JSON on a successful HTTP response', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Portal login</html>'))

    await expect(monitoringApi.listZones()).rejects.toBeInstanceOf(SyntaxError)
  })
})

describe('monitoring API cancellation', () => {
  it('passes the supplied signal to fetch and propagates an in-flight abort', async () => {
    fetchMock.mockImplementationOnce(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          const signal = options?.signal
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
        }),
    )
    const controller = new AbortController()

    const request = monitoringApi.getZoneNodeResourceUsage(zone, { signal: controller.signal })
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal)
    const result = expect(request).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await result
  })

  it('propagates cancellation while reading an HTTP error body', async () => {
    const controller = new AbortController()
    const body = new ReadableStream({
      start(stream) {
        controller.signal.addEventListener('abort', () => stream.error(controller.signal.reason), {
          once: true,
        })
      },
    })
    fetchMock.mockResolvedValueOnce(new Response(body, { status: 503 }))

    const request = monitoringApi.getOperatorResourceUsageHistory(range, {
      signal: controller.signal,
    })
    const result = expect(request).rejects.toMatchObject({ name: 'AbortError' })
    await Promise.resolve()
    controller.abort()
    await result
  })
})

describe('monitoring API response contracts', () => {
  it('preserves scope metadata and omitted domain fields', async () => {
    const scope = {
      provider_id: 'local',
      ambiguous_provider: true,
      zones: [
        {
          id: zone,
          name: 'Local',
          state: 'active',
          metadata: { provider: 'local', location: { region: 'west' } },
          domains: [
            {
              id: '72999238-8ccf-4129-8d86-4e424ae7b50c',
              name: 'Compute',
              kind: 'compute',
              state: 'active',
            },
          ],
        },
      ],
    } satisfies MonitoringScope
    fetchMock.mockResolvedValueOnce(Response.json(scope))

    await expect(monitoringApi.listZones()).resolves.toStrictEqual(scope)
  })

  it('preserves zero, null, omitted readings and coverage in partial workload usage', async () => {
    const workload = {
      capability_instance_id: '47f88e4e-9346-48cc-979b-a7c956dba15a',
      service_instance_id: '0daacb55-3f53-4a2d-b1ab-21edc3dbf27e',
      zone_id: zone,
      control_path_ref: 'k8s-local',
      external_id: null,
    }
    const usage = {
      dimension: 'operator',
      dimension_id: 'local',
      status: 'partial',
      reason: 'incomplete_workload_coverage',
      metrics: { cpu_millicores: 0 },
      coverage: {
        memory_bytes: { expected_workloads: 2, measured_workloads: 0, complete_workloads: 0 },
      },
      workloads: [
        {
          ...workload,
          sample: {
            namespace: 'apps',
            source: 'prometheus',
            status: 'partial',
            cpu_millicores: 0,
            memory_bytes: null,
            metric_coverage: {
              cpu_millicores: { expected_pods: 1, measured_pods: 1, complete_pods: null },
            },
            pods: [{ name: 'workload-pod', cpu_millicores: 0, memory_bytes: null }],
          },
        },
        {
          ...workload,
          capability_instance_id: '469be368-c7f1-4bbe-9ed2-ff1fb29d1e86',
          sample: null,
        },
      ],
    } satisfies CurrentUsage
    fetchMock.mockResolvedValueOnce(Response.json(usage))

    await expect(monitoringApi.getOperatorResourceUsage()).resolves.toStrictEqual(usage)
  })

  it('preserves reported node capacity, missing readings and unavailable nodes', async () => {
    const usage = {
      zone_id: zone,
      scope: 'control_path',
      control_path_refs: ['k8s-local'],
      control_path_ref: 'k8s-local',
      status: 'partial',
      nodes: [
        {
          name: 'worker-1',
          source: 'prometheus',
          status: 'partial',
          cpu_millicores: 0,
          cpu_capacity_millicores: 4000,
          memory_bytes: null,
        },
        {
          name: 'worker-2',
          source: 'prometheus',
          status: 'unavailable',
          reason: 'no_node_measurements',
        },
      ],
    } satisfies NodeUsageResponse
    fetchMock.mockResolvedValueOnce(Response.json(usage))

    await expect(monitoringApi.getZoneNodeResourceUsage(zone)).resolves.toStrictEqual(usage)
  })

  const statistics = {
    min: null,
    avg: null,
    max: null,
    expected_points: 3,
    measured_points: 1,
    complete_points: 0,
    incomplete_points: 1,
    unavailable_points: 2,
    coverage_ratio: 0,
    status: 'partial',
    provisional: { min: 0, avg: 0, max: 0 },
  } satisfies MetricStatistics

  it('preserves historical timestamp strings, gaps, and provisional statistics', async () => {
    const history = {
      dimension: 'zone',
      dimension_id: zone,
      ...range,
      status: 'partial',
      reason: 'incomplete_workload_coverage',
      samples: [
        {
          timestamp: start,
          source: 'prometheus',
          metrics: { cpu_millicores: 0 },
          metric_details: { cpu_millicores: { status: 'incomplete', prometheus_sample_at: start } },
          coverage: {
            cpu_millicores: { expected_workloads: 2, measured_workloads: 1, complete_workloads: 0 },
          },
        },
        {
          timestamp: end,
          source: 'prometheus',
          metrics: {},
          metric_details: { cpu_millicores: { status: 'unavailable', prometheus_sample_at: null } },
          coverage: {
            cpu_millicores: { expected_workloads: 2, measured_workloads: 0, complete_workloads: 0 },
          },
        },
      ],
      statistics: { cpu_millicores: statistics },
    } satisfies HistoricalUsage
    fetchMock.mockResolvedValueOnce(Response.json(history))

    await expect(monitoringApi.getZoneResourceUsageHistory(zone, range)).resolves.toStrictEqual(
      history,
    )
  })

  it('preserves comparison period statuses and nullable changes', async () => {
    const comparison = {
      dimension: 'operator',
      dimension_id: 'local',
      step_seconds: 60,
      baseline: {
        start: periods.baseline_start,
        end: periods.baseline_end,
        status: 'unavailable',
        reason: 'no_contributor_samples',
        statistics: {},
      },
      current: {
        start,
        end,
        status: 'partial',
        reason: null,
        statistics: { cpu_millicores: statistics },
      },
      changes: {
        cpu_millicores: {
          min: { absolute: null, percentage: null },
          avg: { absolute: null, percentage: null },
          max: { absolute: null, percentage: null },
        },
      },
    } satisfies HistoricalComparison
    fetchMock.mockResolvedValueOnce(Response.json(comparison))

    await expect(monitoringApi.compareOperatorResourceUsageHistory(periods)).resolves.toStrictEqual(
      comparison,
    )
  })
})
