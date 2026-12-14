# 04: Improve the consumption history experience

**What to build:** The application developer can inspect Application or Instance resource history when needed, and can understand when no measurements are available without large empty chart areas.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Keep history available after the Instances section and preserve the existing Application-total or Instance selection, comparison, and period options.
- [ ] Keep history refresh available beside the section as a quieter control, preserving on-demand loading and refresh feedback.
- [ ] When the selected period has no measurements, show a compact no-data state instead of large empty charts.
- [ ] Preserve measurement gaps, quality information, and unavailable-history explanations whenever history data exists.
- [ ] Verify selection, comparison, periods, refresh, and no-data behavior through the existing Applications page integration seam.
