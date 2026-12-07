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

**Important:** This is a **demo UI with hardcoded sample data**, not a working OpenOP backend integration. The status indicator is explicitly labeled as simulated. There is no authentication, real permission enforcement, live metrics, or production-grade accessibility certification yet. Do not expose partner or tenant data until authorization is enforced on the **server**, not just hidden in the UI.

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

## Adding to Git

The ZIP **contains the contents of a standalone `frontend/` directory**, without a nested `frontend/` folder. Unzip it *inside* your repository's `frontend/` directory. If that folder already has a `package.json`, a Vite config, or an existing application, compare and merge rather than blindly overwriting them. Never commit `node_modules/`, `dist/`, `.env`, or secrets.

## Design and privacy notes

- The Google Fonts stylesheet was removed so the app does not make a third-party font request by default. It uses a system font stack.
- Actual WCAG 2.2 AA and GDPR compliance depend on testing and the eventual deployment/authentication/data-flow design. This code does **not** claim to be certified or compliant automatically.
- Hash URLs (`#/overview`, `#/zones`, etc.) are intentionally used to avoid adding a routing dependency for a small standalone prototype.
