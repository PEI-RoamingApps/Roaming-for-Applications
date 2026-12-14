# 03: Make Instance details easier to scan

**What to build:** The application developer can compare Instances in a compact, readable table, reach each Access endpoint, and reveal technical details when needed without losing existing lifecycle actions.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] Keep Instance name, Status, Operator, Zone, CPU, and memory readings scannable in the Instances table.
- [x] Keep each Access endpoint visible and copyable from its Instance row.
- [x] Make Instance IDs and secondary technical metadata available through a clear expandable disclosure.
- [x] Preserve verified, provisional, and unavailable measurement distinctions; do not present unavailable readings as zero.
- [x] Preserve confirmation and feedback for standalone Instance termination, and keep Instances belonging to a Deployment from being individually terminated when the Deployment must be terminated as a unit.
- [x] Verify endpoint access, disclosures, measurements, and lifecycle actions through the existing Applications page integration seam.

## Comments

- The Instances table now exposes a "Technical details" disclosure with the Instance ID, Application
  ID, Zone ID, and measured Operator ID, keeping the main row scannable. Verified, provisional, and
  unavailable readings and the standalone/Deployment termination rules are verified through
  `ApplicationsPage.integration.test.tsx`. A manual visual check at wide and narrow viewports remains
  for a human reviewer.

