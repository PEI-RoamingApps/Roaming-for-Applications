# 03: Make Instance details easier to scan

**What to build:** The application developer can compare Instances in a compact, readable table, reach each Access endpoint, and reveal technical details when needed without losing existing lifecycle actions.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Keep Instance name, Status, Operator, Zone, CPU, and memory readings scannable in the Instances table.
- [ ] Keep each Access endpoint visible and copyable from its Instance row.
- [ ] Make Instance IDs and secondary technical metadata available through a clear expandable disclosure.
- [ ] Preserve verified, provisional, and unavailable measurement distinctions; do not present unavailable readings as zero.
- [ ] Preserve confirmation and feedback for standalone Instance termination, and keep Instances belonging to a Deployment from being individually terminated when the Deployment must be terminated as a unit.
- [ ] Verify endpoint access, disclosures, measurements, and lifecycle actions through the existing Applications page integration seam.
