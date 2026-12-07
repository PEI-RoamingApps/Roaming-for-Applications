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
- Availability Zones overview with resource summaries, filtering and sorting.
- Zone Details with resource monitoring, historical charts,
  workload consumption and Kubernetes node information.
- Federation, History and Settings have clearly labeled placeholders.

**Important:** This is a **demo UI with hardcoded sample data**. The session guard checks the Portal operator role before rendering the dashboard. The monitoring pages still use demo values. OEG enforces authorization on its monitoring endpoints. Do not expose partner or tenant data until authorization is enforced on the server.

## Portal session and dashboard proxy

For the validated development VM, open the Portal at http://10.255.16.44:30082 and sign in through Keycloak at http://10.255.16.44:30081. The planned dashboard address is http://10.255.16.44:18080. The anonymous dashboard state links to the Portal's `/api/auth/login`. After signing in, return to the dashboard. The Portal maintains Keycloak tokens server-side. The dashboard reads only `GET /api/auth/me` and uses the Portal's `oop_session` cookie. It does not handle tokens in browser storage.

The production image runs unprivileged Nginx on port 8080. [nginx.conf](nginx.conf) forwards `GET /api/auth/me` and the eight OEG monitoring GET routes to `portal.oop.svc.cluster.local:80`. It rejects other `/api/` paths. Nginx forwards the `oop_session` cookie and preserves Portal `Set-Cookie`, response status, JSON body, and correlation headers. It disables access logging and authenticated response caching. The dashboard proxy allows 90 seconds to read a monitoring response. The Portal's own timeout when calling OEG is independent and can expire sooner.

The development setup relies on a host-only `oop_session` cookie with path `/` on `10.255.16.44`. Browser cookies are shared across ports on that host. This different-port arrangement is development-only and requires all services on the host to be trusted. Production should use HTTPS and a controlled same-origin route for Portal and dashboard traffic. For a different Portal address, set `VITE_PORTAL_LOGIN_URL` to its absolute `/api/auth/login` URL at build time. Local Vite at `localhost:5173` does not automatically share the VM Portal session. A successful Portal session response is a flat JSON object with `subject`, `username`, `email`, `roles`, `organization`, `scopes`, and `products`. The dashboard reads `roles` directly and requires `operator`; `username` and `email` may be null, and `products` is a string array. HTTP 401 means anonymous or expired. It rechecks on focus, page return, visibility changes, and once per minute while open. Successful checks for the same subject keep the dashboard mounted; a changed subject resets its state. A malformed response or upstream failure shows a retryable error.

## Connect real data

- `src/types/monitoring.ts` — small UI-facing data contracts.
- `src/data/demoData.ts` — fictitious snapshot and utilization-series fixtures; replace with API adapters.
- `src/lib/metrics.ts` — consumption-share formatting and calculations.
- `src/pages/OverviewPage.tsx` — Overview composition.
- `src/components/ResourceCharts.tsx` — time filters and charts.
- `src/components/ApplicationsTable.tsx` — top-workload monitoring table.
- `src/components/Sidebar.tsx` — hash-based navigation ready for future Zone pages.
- `src/index.css` — theme, layout, and component styles.

**Metric semantics:** `Instances Running Here` includes incoming partner-origin workloads; `Running at Partners` is excluded from local resource usage. Application CPU/memory percentages are calculated as a fraction of *all locally consumed resources*, not as a fraction of just the displayed top five applications. Capacity, reservation, allocated/requests, and actual utilization are distinct concepts and not substituted for each other here.

**Backend follow-up:** Verify zone/provider ownership, workload-to-zone and workload-to-Kubernetes mappings, source and denominator of usage metrics, operator RBAC, and permission to disclose partner application details before enabling live data.



## Design and privacy notes

- The Google Fonts stylesheet was removed so the app does not make a third-party font request by default. It uses a system font stack.
- Actual WCAG 2.2 AA and GDPR compliance depend on testing and the eventual deployment/authentication/data-flow design. This code does **not** claim to be certified or compliant automatically.
- Hash URLs (`#/overview`, `#/zones`, etc.) are intentionally used to avoid adding a routing dependency for a small standalone prototype.
