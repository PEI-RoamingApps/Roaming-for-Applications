# 04: Improve the consumption history experience

**What to build:** The application developer can inspect Application or Instance resource history when needed, and can understand when no measurements are available without large empty chart areas.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] Keep history available after the Instances section and preserve the existing Application-total or Instance selection, comparison, and period options.
- [x] Keep history refresh available beside the section as a quieter control, preserving on-demand loading and refresh feedback.
- [x] When the selected period has no measurements, show a compact no-data state instead of large empty charts.
- [x] Preserve measurement gaps, quality information, and unavailable-history explanations whenever history data exists.
- [x] Verify selection, comparison, periods, refresh, and no-data behavior through the existing Applications page integration seam.

## Comments

- History stays after Instances with its Application-total/Instance selection, comparison, and
  period options, and keeps the quiet "Refresh history" control beside the section. When the
  selected scope has no measurements for the period, the section now shows a compact
  "No measurements for this period. Try another period or refresh." message instead of empty charts, while measurement gaps,
  quality indications, and unavailable-history explanations remain when data exists. Verified
  through `ApplicationsPage.integration.test.tsx`. A manual visual check at wide and narrow
  viewports remains for a human reviewer.
