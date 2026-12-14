# 02: Organize the Application detail overview and actions

**What to build:** The application developer can quickly understand an Application’s current state and find its primary actions, with the detail page’s sections arranged from summary to operational detail.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] Group the Application name, version, health, data freshness, and page actions in a clear header.
- [x] Keep Deploy prominent and Unregister visually distinct and less prominent, preserving role restrictions, confirmation, disabled conditions, and the prerequisite explanation.
- [x] Keep page-level Refresh in the header; retain section-specific refresh capabilities as quieter controls beside their sections.
- [x] Show the compact Application-level CPU and memory summary before Instances; place consumption history and recent activity after Instances.
- [x] Preserve the distinction between Application totals and per-Instance readings, and preserve navigation back to the filtered Applications list.
- [x] Verify the detail hierarchy and action behavior through the existing Applications page integration seam.

## Comments

- Implemented in `f451948` and verified through `ApplicationsPage.integration.test.tsx`. A manual
  visual check at wide and narrow viewports remains for a human reviewer.
