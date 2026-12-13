# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Telecommunications and edge-cloud operators responsible for monitoring infrastructure, hosted workloads, and federated deployments. Application developers who follow their own applications across operators. Access requires an OpenOP Portal account with the `operator` or `app-provider` role, and each role sees only its own pages.

## Product Purpose

OpenOP Operator Monitoring is an operational dashboard for understanding resource consumption and infrastructure conditions across a provider’s local Availability Zones. Operators use it to identify where usage or pressure is concentrated, inspect the workloads and nodes involved, compare periods, and determine which measurements support a conclusion.

## Positioning

The dashboard connects resource readings to OpenOP’s monitoring scope, service instances, and capability workloads. It shows the coverage and attribution behind aggregate readings and presents Federation Manager inventory alongside locally measured usage.

## Operating Context

- **Overview** provides provider-level resource usage, local application and workload inventories, and federation indicators. Operators can search and filter the inventories and inspect supporting identifiers.
- **Zones** lets operators find a local Availability Zone by name or UUID, inspect verified workload usage, and select a control path to see per-node measurements and capacity.
- **History** supports operator and local-zone usage over preset or custom UTC ranges, equal-duration period comparisons, and underlying data tables for chart readings.
- **Federation** shows the partner registry, confirmed incoming deployments monitored locally, and recorded outgoing deployment lifecycle. Each partner page shows the federation's status, when its term ends, last health check and status history, and lets the operator renew it.
- **Applications** (developers) shows the signed-in developer's applications, instances, failures and recent operations on every operator they run on. Application details compare current CPU and memory and historical readings across authorized instances, with explicit gaps for unavailable telemetry.

## Capabilities and Constraints

- The dashboard uses the Portal session and a same-origin monitoring API proxy. The Portal manages authentication tokens server-side, and OEG authorizes monitoring requests. Preserve session revalidation and the clearing of protected data when access is lost.
- Provider and zone totals depend on verified coverage for each metric. Preserve measured zero, stale readings, provisional values, gaps, unresolved attribution, and unavailable data as distinct states. Keep important warnings, coverage counts, and measurement timestamps available where they affect interpretation.
- Node capacity is reported per node for the selected control path, which can serve multiple zones. Keep measured usage, capacity, allocatable resources, Pod requests and limits, and federation agreement terms distinct so operators can interpret each within its reported scope.
- Federation data covers registry and lifecycle records plus attributable local consumption. Federation status and health checks come from the Federation Manager. Remote resource measurements are unavailable. Historical coverage depends on source telemetry retention and upstream query budgets.

## Brand Commitments

Preserve the established OpenOP Control Center branding, visual identity, navigation, and main page structure. Refine the existing interface in place. Keep terminology consistent across Overview, Zones, History, and Federation.

## Evidence on Hand

- [README.md](README.md) documents the Portal and OEG integration, measurement semantics, and known data limitations.
- [App.tsx](src/App.tsx) records the active routes. The [sidebar](src/components/Sidebar.tsx), [brand mark](src/components/Icon.tsx), and [favicon](public/favicon.svg) show the current OpenOP identity.
- [Test fixtures](src/test/) and [development demo data](src/data/demoData.ts) support local verification. Production monitoring depends on validated, authorized OEG responses.

## Product Principles

1. Make the current state easy to scan and the evidence behind it easy to inspect.
2. Keep operational views compact and readable. Remove duplicate information, decorative elements, unnecessary card wrappers, and generic interface patterns that add no operational value.
3. Use consistent labels, units, and measurement states across summary and detail views.
4. Preserve existing functionality, real data, important warnings, and security behavior as the interface is refined.

## Accessibility & Inclusion

Target WCAG 2.2 AA. Support keyboard navigation and visible focus, screen-reader use, adequate contrast, and responsive layouts. Pair color-coded statuses with text or another perceivable cue so operators with color vision deficiencies can interpret warnings and measurement quality.
