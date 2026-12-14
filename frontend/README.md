# OpenOP · Operator Resource Monitoring (UI 1)

A cleaned, standalone **React 19 + TypeScript + Vite 8 + Tailwind CSS 4** frontend adapted from the Figma Make export. The intended visual language is the agreed-on light, editorial dashboard with a narrow/expandable rail and small blue accents.

## Run locally

Requirements: Node.js 20.19+ (20.x) or 22.12+, and npm.

npm ci
npm run dev

Open http://localhost:5173.

Available commands:

- npm run typecheck — TypeScript validation.
- npm test — Run unit tests.
- npm run build — Create a production build.
- npm run preview — Preview the production build.

## What is implemented

- Expandable/collapsible navigation.
- Live Availability Zones list with lifecycle filtering and search by name or UUID.
- Live zone details with verified workload consumption and per-node infrastructure readings for a selected control path.
- Operator and zone resource history with verified charts, custom ranges, and period comparisons.
- Federation and Settings have clearly labeled placeholders.

The Overview and Availability Zones use live OEG monitoring data after Portal operator authentication. OEG enforces authorization on its monitoring endpoints. Demo zone pages can be enabled only during local development with `VITE_MONITORING_DEMO_MODE=true`.

## Portal session and dashboard proxy

For the validated development VM, open the Portal at http://10.255.16.44:30082 and sign in through Keycloak at http://10.255.16.44:30081. The VM A dashboard address is http://10.255.16.44:30083. The anonymous dashboard state links to the Portal's `/api/auth/login`. After signing in, return to the dashboard. The Portal maintains Keycloak tokens server-side. The dashboard reads only `GET /api/auth/me` and uses the Portal's `oop_session` cookie. It does not handle tokens in browser storage.

The production image runs unprivileged Nginx on port 8080. [nginx.conf](nginx.conf) forwards `GET /api/auth/me` and the ten OEG monitoring GET routes to `portal.oop.svc.cluster.local:80`. The federation entry allows the exact `/api/oeg/platform/v1/monitoring/federation` path. It also forwards three federation reads (the partner list, a partner's latest federation and a federation's status history) and one write, `POST …/federations/{context}/renew`. For operator alerts it forwards `GET /api/oeg/platform/v1/alerts` and two writes, `POST …/alerts/{uuid}/acknowledge` and `POST …/alerts/{uuid}/resolve`. For developers it forwards nine reads of their own data (`apps`, `appinstances`, `deployments` and `edge-cloud-zones` of Edge Application Management, and `alerts`, `operations`, `notification-failures`, `applications/{uuid}/resource-usage` and `applications/{uuid}/resource-usage/history` under `/platform/v1/developer`). It rejects other `/api/` paths. The Portal refuses a write whose `Origin` differs from `Host`, so the renewal and alert action routes pass the browser's `Host` with its port. Nginx forwards the `oop_session` cookie and preserves Portal `Set-Cookie`, response status, JSON body, and correlation headers. It disables access logging and authenticated response caching. The dashboard proxy allows 90 seconds to read a monitoring response. The Portal's own timeout when calling OEG is independent and can expire sooner.

The development setup relies on a host-only `oop_session` cookie with path `/` on `10.255.16.44`. Browser cookies are shared across ports on that host. This different-port arrangement is development-only and requires all services on the host to be trusted. Production should use HTTPS and a controlled same-origin route for Portal and dashboard traffic. For a different Portal address, set `VITE_PORTAL_LOGIN_URL` to its absolute `/api/auth/login` URL at build time. Local Vite at `localhost:5173` does not automatically share the VM Portal session. A successful Portal session response is a flat JSON object with `subject`, `username`, `email`, `roles`, `organization`, `scopes`, and `products`. The dashboard reads `roles` directly and requires `operator` or `app-provider`; `username` and `email` may be null, and `products` is a string array. HTTP 401 means anonymous or expired. It rechecks on focus, page return, visibility changes, and once per minute while open. Successful checks for the same subject keep the dashboard mounted; a changed subject resets its state. A malformed response or upstream failure shows a retryable error.

Each Portal session check has a 15-second browser deadline. At the deadline the dashboard aborts the request and shows the retryable authentication unavailable state. The check settles even if the request is still pending. Any late response is ignored, and a later check can restore access to a valid operator session.

## Live Infrastructure Overview

The Overview reads monitoring scope and current operator usage through the same-origin Portal proxy. Each request is tied to a query key within the authenticated subject's dashboard. Changing the key or subject, or disabling a query, discards the old result and aborts its request. Returning to a previous key requires a fresh validated result, including after key changes made in a hidden tab. Each endpoint allows one active request, polls every 30 seconds in a visible tab, and refreshes when the tab becomes visible. The Refresh button requests both endpoints. A monitoring request times out after 75 seconds. A retained result is marked stale after 60 seconds or after a transient refresh failure, whichever comes first.

A monitoring 401 or 403 immediately invalidates all protected monitoring results and aborts outstanding requests. One Portal session check runs at a time. If a routine session check was already running, a fresh check follows it. A confirmed operator session reloads eligible queries. A 403 pauses the denied query until an explicit Refresh or a subject change. A 401 permits one automatic retry for that query after Portal confirmation. A second 401 before a successful monitoring response pauses that query. Routine successful Portal checks for the same subject preserve the mounted dashboard. OEG continues to authorize each monitoring request.

The scope and usage queries handle transient errors independently. Network failures, timeouts, rate limits and transient upstream errors may retain the last validated result for that query. Identity conflicts, missing resources and malformed responses clear the affected result. An ambiguous scope also pauses aggregate usage reads until the scope is resolved. The UI shows classified error messages and omits upstream bodies and diagnostics.

Scope supplies the provider identifier and local zone count. Operator usage supplies workload rows and verified aggregate metrics. Service instance counts deduplicate IDs. Workload counts reflect capability instances in the monitoring inventory. CPU is shown in vCPU (the API reports millicores), memory and storage use IEC units with one decimal place, and network cards show both byte readings and rates. A verified total requires complete coverage across the workloads returned by SRM. The validator checks coverage counts, unique identifiers, finite measurements and timezone-aware observation times. Zero is a reported value. An omitted or null value does not contribute to any total.

The last successful usage response records when the browser accepted a validated result. Workload observation and evaluation times and the individual metric sample times come from the API when supplied. Workload readings with incomplete coverage or ambiguous attribution are marked provisional. The operator aggregate cards use SRM's verified totals. When coverage is incomplete, a card shows a lower bound (`≥`, announced as "At least") summed from the measured workloads whose identity is verified, together with a "Partial data" badge and the number of workloads it is based on. Missing workloads can only add consumption, so the bound never overstates usage.

The test suite includes mounted React tests in jsdom with controlled Portal and OEG responses and simulated time, plus unit tests for payload validation and metric mapping. These tests cover request races, authorization recovery, and rendering. Deployed Portal and OEG behavior still requires environment verification.

## Enriched local application inventory

The Overview groups monitored workloads by SRM service specification ID and provider ID. The group uses the canonical application name only when OEG verified the same registration, public application ID and name for every service instance in the group. If any mapping is missing or disagrees, the whole group uses the service specification identity. A service instance contributes all its distinct monitored capabilities to one group. Instances without a consistent specification and provider identity remain visible as ungrouped. Application registration counts and service specification counts are shown separately. Zone details and the Overview workload table show SRM instance references, capability names, lifecycle, provider and confirmed origin, with UUIDs available in expandable details. Search matches names, references and IDs. Filters cover origin and service lifecycle, and usage sorts put verified measurements first.

CPU, memory and ephemeral storage are verified independently. Every workload in the group must have complete pod coverage for the metric before a total is shown. Older Kubernetes Metrics API CPU and memory readings qualify when all distinct expected pod records carry the metric. Incomplete and ambiguous rows are excluded from verified totals. Reported zero stays visible. A share requires a positive verified operator total that agrees with the sum of the same verified workload metric. A group that exceeds the operator total has no share. CPU comparisons allow relative rounding error up to `1e-12` of the operator total, and a CPU share within that excess is displayed as 100%. Byte comparisons are exact. Coverage counts indicate where group totals are unavailable.

Incoming counts deduplicate service instances with consistent confirmed partner evidence across their workloads. Unknown origins are reported separately. Earlier API responses remain usable with unidentified workloads. A service instance with any missing workload inventory remains ungrouped while its verified readings still contribute to operator totals. OEG canonical names depend on a matching local deployment and registration. The inventory covers workloads monitored in local zones and includes incoming workloads hosted there. Ephemeral storage measures temporary workload storage. The catalogue records deployment intent. Live resource requests and limits, scheduling availability and reservations require Kubernetes Pod specifications and scheduling or reservation data.

## Federation monitoring

The Federation page and Overview indicators read the FM inventory through OEG, separately from current SRM usage. A partner can be registered with pending, active, suspended or decommissioned status. Active registration describes the registry. Outgoing active instances have a recorded successful install and no completed removal of that install. A partial response shows a lower bound when records confirm a positive count. An empty complete response can show zero. An unavailable source has no current count.

Incoming counts cover monitored local service instances with consistent SRM deployment evidence. The partner must match both the provider UUID and the MCC/MNC from those records. Ambiguous, missing or conflicting evidence stays unresolved, including when SRM withholds inventory because provider ownership disagrees. Local partner consumption covers only attributed monitored workloads with verified per-metric coverage. The dashboard has no source of remote measurements. FM agreement terms represent contractual reserved resources and quota limits. Scheduling allocations would require separate evidence.

Each registered partner shows the status of our outbound federation and FM's last health check, and links to `#/federation/<partner uuid>` with the status history and renewal. FM's lookup returns the partner's latest federation in any status, with `federationRenewalDate` and `federationExpiryDate`. The list and the partner page show the end of the term, warn from 14 days before it and mark it expired after it; a missing date reads "Not reported". With an older FM, which answers only for an available federation and without dates, the dashboard takes the federation named by the partner's latest health check and reads its status from the last history entry. Renewal asks for confirmation and is offered only while the federation is available and the registration active. It needs the OEG `/renew` route.

## Developer applications

The signed-in user's roles decide the menu. `operator` opens Overview, Zones, Federation and History. `app-provider` opens Applications. A user with both roles gets both. A page outside the user's roles is never requested, and OEG authorizes every request regardless of the menu.

Alerts (`#/alerts`, operators only) lists the gateway's open alerts: failed and slow operations, failed instances and unavailable federation partners, one per partner federation. Active alerts come first, then by severity and the most recent signal. An operator can acknowledge an alert, which keeps it open, or resolve it after confirming; the gateway opens it again if the problem returns. Resolved shows the closed ones. The list refreshes every 30 seconds in a visible tab. It needs OEG's `/platform/v1/alerts` routes (OEG PR #4), which check the operator role with a verified token.

Applications shows the developer's own applications, instances, operators and zones, failures with a plain reason, and recent operations. OEG limits the data to the signed-in developer. Filters by application, operator, zone and status stay in the address. Alerts and operations need OEG's `/platform/v1/developer` routes; when they fail, only that part of the page is hidden. Failed notifications lists the status notifications OEG could not deliver to the developer's endpoints in the last 7 days, with the endpoint (scheme, host and path only) and a plain reason such as the HTTP status it answered with. It needs OEG's `/platform/v1/developer/notification-failures` route; when it fails, only that section is hidden. Open an application to read CPU and memory through GET `/platform/v1/developer/applications/{app_id}/resource-usage` and its `/history` path. The Portal sends the session cookie and OEG derives the provider from the verified token. Current readings refresh every 30 seconds in a visible tab. History loads on demand for the last hour, six hours or day. Choose an instance in Show and another in Compare with to overlay both on the same UTC grid. Developer totals include only workloads with verified ownership. Provisional values show partial metric coverage for those workloads. Gaps and unavailable remote instances never count as zero. Developer history requires trusted controller-generation evidence from the historical ownership collector. Periods without verified ownership remain unavailable. See the [deployment guide](../docs/epic3-deployment.md) for the evidence required.

## Live Availability Zones and infrastructure nodes

The Zones list and direct `#/zones/<uuid>` links use the same local monitoring scope as the Overview. The list shows lifecycle and domain metadata without fetching usage for each zone. After the scope confirms membership, the details page requests current zone workload usage and node monitoring. Removal from the refreshed scope cancels those requests and closes the details view. Zone aggregates are limited to verified workload measurements with complete contributor coverage. The service instance count deduplicates IDs reported in the workload inventory.

### Zone capacity

The Zones list also reads `GET /platform/v1/monitoring/zones/capacity`, the SRM's capacity summary of each active zone (roadmap 4.4). For every zone the SRM adds up the nodes' allocatable CPU and memory and the requests of the pods scheduled on them, and reports allocatable, reserved (pod requests), available, utilization and a status against its thresholds (roadmap 4.3). The page uses the glossary words: Allocatable, Reserved and Available, and the statuses Normal, Elevated, Overloaded and Capacity unavailable. Overloaded and unavailable come from the SRM. Elevated uses the SRM's warning threshold; an older SRM that sends none falls back to the dashboard's elevated level (`VITE_MONITORING_PRESSURE_ELEVATED`, 80% by default), so the list and the node view agree. Above the list, a zone capacity summary counts the zones in each status, most pressing first, and links the overloaded, elevated and unavailable ones. It does not add CPU or memory across zones: zones that share a cluster each report all of its nodes, so a sum would count them twice. Each zone shows its status with CPU and memory bars marked at the thresholds, and a capacity status filter also offers zones whose capacity is not reported. A zone counted from only some of its nodes carries the Partial data badge, with the reason; a zone the SRM could not read shows Capacity unavailable and the reason instead of figures. The SRM summarizes active zones only, so a zone in another state says so; an active zone without a capacity entry shows that its capacity is not reported. Memory arrives in decimal megabytes and is shown in IEC units. A capacity failure leaves the zone list available. These totals come from the SRM; the node views below keep their per-node figures.

SRM discovers control paths from active compute bindings. It selects a sole active path automatically. When several paths are returned, choose one to view its measurements. Changing zones or paths cancels the previous request and clears its readings. The dashboard polls only the selected node query and allows discovery to be retried if the selected path disappears. A path can serve multiple zones, so capacity is shown per node for that path. The dashboard neither combines capacities across paths nor calculates a zone capacity total.

CPU and memory show usage, capacity and allocatable separately. The utilization denominator is the positive capacity reported for that node. The usage and capacity must both be verified. Per-metric quality can establish verification for a partial node, and an available node sample can supply values without per-metric detail. Readings above 100% remain visible. Allocatable is the reported Kubernetes quantity. Usage, requests, reservations and scheduling availability are distinct. Filesystem capacity, used, free and available describe the reported mountpoint. Workload ephemeral storage is a separate measurement.

The active adapter determines which readings and timestamps are available. Node monitoring distinguishes absent paths, unsupported adapters, failed collection, empty inventories and partial responses. The interface preserves measured zeros and marks missing readings unavailable. It shows observation, evaluation and individual sample times when reported.

### Node allocation and utilization pressure

Zone Details displays total node measurements beside the Kubernetes node's capacity and allocatable resources. Pod-spec requests and explicit configured container limit sums come from the optional Pod inventory, with coverage for each resource. A verified request and comparable allocatable value provide a requested/allocatable percentage and an estimate of unrequested allocatable. Overcommit remains visible as negative headroom. The scheduler also considers placement constraints and live scheduler state.

The CPU, memory and selected filesystem badges independently use verified usage divided by capacity. Default thresholds are 80% for elevated and 90% for high. Set both `VITE_MONITORING_PRESSURE_ELEVATED` and `VITE_MONITORING_PRESSURE_HIGH` at build time to override them with increasing positive percentages up to 100. Missing comparisons show unknown. Actual Kubernetes conditions appear separately. Pressure is shown for inspected control paths in Zone Details. The dashboard has no verified identity for aggregating capacity across paths and no source that equates node filesystem space with Kubernetes ephemeral-storage allocations.

Federation agreement terms have distinct contractual reserved resources and quota limits. The agreement inventory is separate from these node views and a scheduler allocation or reservation ledger would require a dedicated source.

## Historical resource usage and period comparisons

Overview and zone details load history when a preset is selected. The History page starts with one hour of operator history, supports switching to a local zone, and offers custom UTC date and time inputs. The 15-minute, 1-hour, 24-hour and 7-day presets use 30-, 30-, 120- and 600-second steps, respectively. A range includes its starting point and each subsequent step through its end. At most 3,000 evaluation points are allowed. Custom ranges use a whole-second step of at least 30 seconds, increased as needed. The selected resolution and point count are displayed.

Comparisons use equal-duration periods and a shared step under a combined 3,000-point limit. The default baseline starts one period earlier and ends one evaluation step before the current start, so the two inclusive grids share no points. Custom comparisons accept two equal-duration UTC ranges. Differences come from SRM and represent current minus baseline. Percentage change is unavailable when the verified baseline is zero or missing.

Dates are captured when a preset is selected or custom dates are applied. Refresh repeats that fixed query. Select a preset again to move it to the latest window. History does not poll, and switching between usage and comparison cancels the previous request. Changes to time, scope, or session invalidate the old result. A transient failure can leave the last validated response for the same query visible with a stale indication. The response time records when the dashboard fetched the data. Evaluation and source sample times describe the measurements themselves.

Charts use SVG with the existing React stack. They show verified CPU in vCPU, memory and ephemeral storage in IEC units, and receive and transmit rates in IEC units per second. A verified point needs an available metric and complete coverage of a positive expected workload count. Missing and provisional points break the line. The underlying data table identifies gaps, zero readings and provisional values. Verified and provisional statistics are displayed separately from the backend without recalculating averages. History has no capacity denominator for utilization percentages. Prometheus telemetry retention, workload lifetimes and upstream query budgets limit how much history can be collected. The dashboard can show unavailable or incomplete measurements even when the requested range is valid.

## Code organization

- `src/lib/monitoringValidation.ts` validates the OEG scope, current workload usage and node responses at runtime.
- `src/lib/liveMonitoring.ts` loads validated responses and maps verified values to display units, inventory counts and node utilization.
- `src/hooks/useMonitoringEndpoint.ts` manages query keys, polling, cancellation and refresh. `src/hooks/monitoringAccess.tsx` coordinates invalidation across monitoring queries.
- `src/pages/OverviewPage.tsx` renders the Overview, with history loaded on selection.
- `src/components/HistoricalMonitoring.tsx` and `src/pages/HistoryPage.tsx` share historical retrieval, charts and statistics. `src/lib/historicalValidation.ts` checks response identity, times, coverage and statistics.
- `src/pages/LiveZonesPage.tsx`, `src/pages/LiveZoneDetailsPage.tsx` and `src/components/ZoneNodeMonitoring.tsx` render the live zone inventory and selected infrastructure measurements.
- `src/pages/DemoZonesRoute.tsx` loads the existing demo components and fixtures through a development-only import.

## Design and privacy notes

- The Google Fonts stylesheet was removed so the app does not make a third-party font request by default. It uses a system font stack.
- Actual WCAG 2.2 AA and GDPR compliance depend on testing and the eventual deployment/authentication/data-flow design. This code does **not** claim to be certified or compliant automatically.
- Hash URLs (`#/overview`, `#/zones`, etc.) are intentionally used to avoid adding a routing dependency for a small standalone prototype.
