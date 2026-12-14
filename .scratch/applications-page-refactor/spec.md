# Applications Page Refactor

Status: ready-for-agent

## Problem Statement

Application developers find the Applications pages confusing and overloaded. On the detail page, actions are scattered, usage controls are separated from the information they affect, the Instances table is wide and difficult to scan, and history charts take substantial space even when there are no measurements. On the list page, inventory and operational information compete for attention.

## Solution

Restructure the Applications list and detail pages around the developer’s monitoring tasks, using the project’s shared page patterns. Make Application health and inventory easy to scan, keep lower-priority activity available on demand, group page actions, and reduce the detail page’s visual density.

Preserve all existing user-facing capabilities and domain behavior. Keep the existing Application, Operator, Zone, and Status filters; add removable filter chips and **Clear all**. Keep Access endpoints visible and copyable, and show a compact no-data state instead of large empty charts.

## User Stories

1. As an application developer, I want to see whether my Applications are running or need attention near the top of the list, so that I can identify problems quickly.
2. As an application developer, I want the list to show the number of registered Applications and the state of their Instances, so that I can understand the overall situation at a glance.
3. As an application developer, I want failed Instances and relevant operation alerts grouped as attention items, so that failures are not lost among routine data.
4. As an application developer, I want to scan each Application’s name, version, health, Instance counts, Operators, and Zones, so that I can find the Application I need.
5. As an application developer, I want to filter Applications by Application, Operator, Zone, and Status, so that I can focus on a relevant subset.
6. As an application developer, I want active filters represented by removable chips, so that I can see and remove individual constraints without reopening each control.
7. As an application developer, I want to clear all active filters with one action, so that I can return to the complete inventory.
8. As an application developer, I want list filters preserved in the URL, so that refreshes and navigation do not unexpectedly lose my selection.
9. As an application developer, I want the filter state retained when I open an Application and return to the list, so that I can continue where I left off.
10. As an application developer, I want recent operations available in a secondary, expandable section, so that routine activity does not overwhelm the inventory.
11. As an application developer, I want a concise preview or count for collapsed recent operations, so that I know whether there is more activity to inspect.
12. As an application developer, I want to expand recent operations and access the existing full list, so that I can investigate an operation when needed.
13. As an application developer, I want failed notification details available in a secondary, expandable section, so that delivery problems remain discoverable without dominating the page.
14. As an application developer, I want notification delivery failures to remain distinct from operation failures, so that I do not mistake a failed notification for a failed Deployment.
15. As an application developer, I want the Register application action easy to find, so that I can register software without obscuring monitoring information.
16. As an application developer, I want empty registration and empty filter states to explain what happened and offer the appropriate next step, so that an empty view is not ambiguous.
17. As an application developer, I want an Application’s name, version, health, and data freshness visible on its detail page, so that I can understand its current state before exploring further.
18. As an application developer, I want the detail page’s Deploy, Unregister, and page Refresh actions grouped near the Application context, so that I can find the main actions together.
19. As an application developer, I want Deploy to remain the prominent Application action and Unregister to remain visually distinct and less prominent, so that the action hierarchy is clear.
20. As an application developer, I want Application unregistration to remain disabled while Instances or Deployments exist, with the current explanation and confirmation, so that I understand the prerequisite and cannot unregister prematurely.
21. As an application developer, I want application-level CPU and memory totals near the top of the detail page, so that I can understand overall resource use without searching through individual Instances.
22. As an application developer, I want measurement values to retain their quality indication, so that I can distinguish verified, provisional, and unavailable readings.
23. As an application developer, I want Instances to remain the main operational section of the detail page, so that I can see where the Application is running and what is happening.
24. As an application developer, I want each Instance’s name, Status, Operator, Zone, CPU, and memory easy to scan, so that I can compare running copies.
25. As an application developer, I want each Access endpoint visible and copyable from its Instance row, so that I can reach the running Instance without searching through technical details.
26. As an application developer, I want an Instance ID and secondary technical metadata available through a clear disclosure, so that technical details are accessible without crowding the main view.
27. As an application developer, I want unavailable or unverified resource measurements to remain clearly indicated, so that a missing reading is not mistaken for zero or a verified value.
28. As an application developer, I want to terminate a standalone Instance only after confirmation and retain the existing pending, accepted, and failure feedback, so that I understand the result of the action.
29. As an application developer, I want Instances belonging to a Deployment to remain identifiable as part of that Deployment, so that I do not mistake a Deployment-level action for an individual Instance action.
30. As an application developer, I want to terminate a Deployment as a unit after confirmation, so that its Instances retain the existing group-level lifecycle behavior.
31. As an application developer, I want consumption history available on demand, so that I can investigate resource trends without making the initial detail view unnecessarily dense.
32. As an application developer, I want to select Application totals or an Instance, compare two Instances, and select the existing history periods, so that I can investigate usage at the needed scope and timeframe.
33. As an application developer, I want a compact message when history has no measurements, so that an empty result does not occupy large blank chart areas.
34. As an application developer, I want history refresh, measurement gaps, and quality indications retained, so that I can refresh and interpret available historical data.
35. As an application developer, I want recent operations scoped to the current Application on its detail page, so that I can understand what happened to that Application.
36. As an application developer, I want partial Deployment feedback to explain that successfully started Instances remain running, so that I do not assume the system rolled back the successful work.
37. As an application developer, I want Application-specific notification delivery failures available on the detail page, so that I can investigate delivery issues for that Application.
38. As an application developer, I want Register, Deploy, Unregister, and termination actions to remain limited to the existing authorized roles, so that the refactor does not change who can manage Applications.
39. As an application developer, I want the pages to remain usable at wide and narrow viewport sizes, so that the new hierarchy works across screen sizes.
40. As an application developer, I want the pages to remain navigable with assistive technology and keyboard controls, so that the refactor does not reduce accessibility.

## Implementation Decisions

- Refactor both the Applications list and Application detail presentation.
- Preserve the existing registration and deployment forms and all action flows. Do not change their domain behavior or API contracts.
- On the list, prioritize summary indicators, attention items, and the Application inventory. Keep Register application easy to find and Deploy contextual to an Application.
- Keep recent operations and failed notification details available in expandable sections, with a concise preview or count.
- Keep Application, Operator, Zone, and Status filters. Preserve URL state; add removable filter chips and **Clear all**. Do not add a Period filter.
- On detail, group title, Application context, status, freshness, and page actions. Put the compact resource summary before Instances, followed by history and recent activity.
- Keep Deploy prominent, Unregister visually distinct and less prominent, and page-level Refresh in the header. Retain usage and history refresh capabilities as quieter controls beside their sections. Keep Instance termination with its row.
- Keep the Instances table and its primary operational information scannable. Keep Access endpoints visible and copyable; place Instance IDs and secondary technical metadata in expandable details.
- Keep the Application-level CPU and memory totals distinct from per-Instance readings. Retain quality indications for measurements.
- Retain history selectors, comparison, periods, refresh behavior, and gap/quality information. When no measurements exist, show a compact no-data state rather than large empty chart areas.
- Use a small number of consistent visual groups, with whitespace to separate them. Avoid excessive cards, dividers, and dense table cells.
- Preserve the existing distinctions among Application registration, Deployment, Instance, Access endpoint, Termination, Application unregistration, and Notification delivery failure. No glossary or domain-model changes are required.

## Testing Decisions

- Use the existing Applications page integration suite as the single automated test seam. It renders the application through its session guard with mocked API responses, allowing coverage across the list and detail pages without adding a lower-level seam.
- Tests should assert external behavior and accessible user-visible outcomes, not specific component structure, CSS classes, or implementation details.
- Cover:
  - Filter behavior, URL persistence, removable chips, **Clear all**, and filter-preserving navigation.
  - List summary and attention information, plus collapsed and expanded operations and notification sections.
  - Existing empty states and the Register application entry point.
  - Detail action availability, authorization, confirmation, disabled Unregister explanation, and action feedback.
  - Instance information, endpoint copying, technical-detail disclosure, and termination behavior.
  - History selection, comparison, periods, refresh behavior, and the compact no-data state.
  - Existing partial-data, notification-delivery, and partially completed Deployment explanations.
- Prior art includes the existing Applications page integration tests and the project’s integration tests for alerts, history, and other monitoring pages.
- Perform a manual visual check at wide and narrow viewports for hierarchy, density, and responsive layout. The current jsdom-based test seam does not measure rendered visual quality.

## Out of Scope

- Changing backend services, API contracts, schemas, or authorization rules.
- Changing Application registration, Deployment, Instance termination, or unregistration semantics.
- Adding a Period filter or removing the existing Status filter.
- Refactoring unrelated dashboards or operator Applications views.
- Updating the written UI principles, glossary, or ADRs.
- Introducing a new screenshot or browser-test framework.

## Further Notes

- The existing UI guidance specifies Period for the developer Applications filters. The agreed behavior intentionally retains Status instead, and the guidance will remain unchanged.
- The test seam was confirmed with the user: one page-level integration suite plus a manual visual check at wide and narrow viewports.
