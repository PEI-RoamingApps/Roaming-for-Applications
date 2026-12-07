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
- Federation, History and Settings have clearly labeled placeholders.

The Overview and Availability Zones use live OEG monitoring data after Portal operator authentication. OEG enforces authorization on its monitoring endpoints. Demo zone pages can be enabled only during local development with `VITE_MONITORING_DEMO_MODE=true`.

## Portal session and dashboard proxy

For the validated development VM, open the Portal at http://10.255.16.44:30082 and sign in through Keycloak at http://10.255.16.44:30081. The planned dashboard address is http://10.255.16.44:18080. The anonymous dashboard state links to the Portal's `/api/auth/login`. After signing in, return to the dashboard. The Portal maintains Keycloak tokens server-side. The dashboard reads only `GET /api/auth/me` and uses the Portal's `oop_session` cookie. It does not handle tokens in browser storage.

The production image runs unprivileged Nginx on port 8080. [nginx.conf](nginx.conf) forwards `GET /api/auth/me` and the eight OEG monitoring GET routes to `portal.oop.svc.cluster.local:80`. It rejects other `/api/` paths. Nginx forwards the `oop_session` cookie and preserves Portal `Set-Cookie`, response status, JSON body, and correlation headers. It disables access logging and authenticated response caching. The dashboard proxy allows 90 seconds to read a monitoring response. The Portal's own timeout when calling OEG is independent and can expire sooner.

The development setup relies on a host-only `oop_session` cookie with path `/` on `10.255.16.44`. Browser cookies are shared across ports on that host. This different-port arrangement is development-only and requires all services on the host to be trusted. Production should use HTTPS and a controlled same-origin route for Portal and dashboard traffic. For a different Portal address, set `VITE_PORTAL_LOGIN_URL` to its absolute `/api/auth/login` URL at build time. Local Vite at `localhost:5173` does not automatically share the VM Portal session. A successful Portal session response is a flat JSON object with `subject`, `username`, `email`, `roles`, `organization`, `scopes`, and `products`. The dashboard reads `roles` directly and requires `operator`; `username` and `email` may be null, and `products` is a string array. HTTP 401 means anonymous or expired. It rechecks on focus, page return, visibility changes, and once per minute while open. Successful checks for the same subject keep the dashboard mounted; a changed subject resets its state. A malformed response or upstream failure shows a retryable error.

Each Portal session check has a 15-second browser deadline. At the deadline the dashboard aborts the request and shows the retryable authentication unavailable state. The check settles even if the request is still pending. Any late response is ignored, and a later check can restore access to a valid operator session.

## Live Infrastructure Overview

The Overview reads monitoring scope and current operator usage through the same-origin Portal proxy. Each request is tied to a query key within the authenticated subject's dashboard. Changing the key or subject, or disabling a query, discards the old result and aborts its request. Returning to a previous key requires a fresh validated result, including after key changes made in a hidden tab. Each endpoint allows one active request, polls every 30 seconds in a visible tab, and refreshes when the tab becomes visible. The Refresh button requests both endpoints. A monitoring request times out after 75 seconds. A retained result is marked stale after 60 seconds or after a transient refresh failure, whichever comes first.

A monitoring 401 or 403 immediately invalidates all protected monitoring results and aborts outstanding requests. One Portal session check runs at a time. If a routine session check was already running, a fresh check follows it. A confirmed operator session reloads eligible queries. A 403 pauses the denied query until an explicit Refresh or a subject change. A 401 permits one automatic retry for that query after Portal confirmation. A second 401 before a successful monitoring response pauses that query. Routine successful Portal checks for the same subject preserve the mounted dashboard. OEG continues to authorize each monitoring request.

The scope and usage queries handle transient errors independently. Network failures, timeouts, rate limits and transient upstream errors may retain the last validated result for that query. Identity conflicts, missing resources and malformed responses clear the affected result. An ambiguous scope also pauses aggregate usage reads until the scope is resolved. The UI shows classified error messages and omits upstream bodies and diagnostics.

Scope supplies the provider identifier and local zone count. Operator usage supplies workload rows and verified aggregate metrics. Service instance counts deduplicate IDs. Workload counts reflect capability instances in the monitoring inventory. CPU uses millicores, memory and storage use IEC units, and network cards show both byte readings and rates. A verified total requires complete coverage across the workloads returned by SRM. The validator checks coverage counts, unique identifiers, finite measurements and timezone-aware observation times. Zero is a reported value. An omitted or null value does not contribute to any total.

The last successful usage response records when the browser accepted a validated result. Workload observation and evaluation times and the individual metric sample times come from the API when supplied. Workload readings with incomplete coverage or ambiguous attribution are marked provisional. Workload samples are excluded from the frontend's verified aggregate calculations, which use only SRM's totals.

The test suite includes mounted React tests in jsdom with controlled Portal and OEG responses and simulated time, plus unit tests for payload validation and metric mapping. These tests cover request races, authorization recovery, and rendering. Deployed Portal and OEG behavior still requires environment verification.

Historical charts, scheduling availability, platform health, commercial application names and federation ownership require separate integrations. Ephemeral storage measures temporary workload storage. Other production pages indicate where live data is pending.

## Live Availability Zones and infrastructure nodes

The Zones list and direct `#/zones/<uuid>` links use the same local monitoring scope as the Overview. The list shows lifecycle and domain metadata without fetching usage for each zone. After the scope confirms membership, the details page requests current zone workload usage and node monitoring. Removal from the refreshed scope cancels those requests and closes the details view. Zone aggregates are limited to verified workload measurements with complete contributor coverage. The service instance count deduplicates IDs reported in the workload inventory.

SRM discovers control paths from active compute bindings. It selects a sole active path automatically. When several paths are returned, choose one to view its measurements. Changing zones or paths cancels the previous request and clears its readings. The dashboard polls only the selected node query and allows discovery to be retried if the selected path disappears. A path can serve multiple zones, so capacity is shown per node for that path. The dashboard neither combines capacities across paths nor calculates a zone capacity total.

CPU and memory show usage, capacity and allocatable separately. The utilization denominator is the positive capacity reported for that node. The usage and capacity must both be verified. Per-metric quality can establish verification for a partial node, and an available node sample can supply values without per-metric detail. Readings above 100% remain visible. Allocatable is the reported Kubernetes quantity. Usage, requests, reservations and scheduling availability are distinct. Filesystem capacity, used, free and available describe the reported mountpoint. Workload ephemeral storage is a separate measurement.

The active adapter determines which readings and timestamps are available. Node monitoring distinguishes absent paths, unsupported adapters, failed collection, empty inventories and partial responses. The interface preserves measured zeros and marks missing readings unavailable. It shows observation, evaluation and individual sample times when reported. C.5 covers historical charts. C.6 covers commercial application identity and federation ownership.

## Code organization

- `src/lib/monitoringValidation.ts` validates the OEG scope, current workload usage and node responses at runtime.
- `src/lib/liveMonitoring.ts` loads validated responses and maps verified values to display units, inventory counts and node utilization.
- `src/hooks/useMonitoringEndpoint.ts` manages query keys, polling, cancellation and refresh. `src/hooks/monitoringAccess.tsx` coordinates invalidation across monitoring queries.
- `src/pages/OverviewPage.tsx` renders the live Overview and the pending history state.
- `src/pages/LiveZonesPage.tsx`, `src/pages/LiveZoneDetailsPage.tsx` and `src/components/ZoneNodeMonitoring.tsx` render the live zone inventory and selected infrastructure measurements.
- `src/pages/DemoZonesRoute.tsx` loads the existing demo components and fixtures through a development-only import.

## Design and privacy notes

- The Google Fonts stylesheet was removed so the app does not make a third-party font request by default. It uses a system font stack.
- Actual WCAG 2.2 AA and GDPR compliance depend on testing and the eventual deployment/authentication/data-flow design. This code does **not** claim to be certified or compliant automatically.
- Hash URLs (`#/overview`, `#/zones`, etc.) are intentionally used to avoid adding a routing dependency for a small standalone prototype.
