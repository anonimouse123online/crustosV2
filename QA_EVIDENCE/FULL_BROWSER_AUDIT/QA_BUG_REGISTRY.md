# QA Bug Registry

Audit date: 2026-11-15. Both items are open. Screenshot behavior was observed in the active Edge Computer Use session; screenshot files could not be exported through the exposed interface.

## BUG-001 — Notifications bell does not open a visible panel

- **Bug ID:** BUG-001
- **Module:** Application shell / notifications
- **Feature:** Header notifications bell
- **Severity:** LOW
- **Expected behavior:** Clicking the bell should open the notifications view/panel or show an explicit empty state.
- **Actual behavior:** Clicking the bell twice while on Settings left the page unchanged; no panel, list, or empty state appeared.
- **Steps to reproduce:** Open Settings in the active application; click the header bell; observe no visible change; click again and observe the same result.
- **Console/API error:** No related console exception or failed request was observed in the captured session.
- **Screenshot:** Observed in the interactive Edge session; no exportable screenshot path was exposed by Computer Use.
- **Status:** OPEN

## BUG-002 — React DOM nesting warning on New Shift Report

- **Bug ID:** BUG-002
- **Module:** Shift Reports
- **Feature:** New Shift Report form markup
- **Severity:** LOW
- **Expected behavior:** Render valid HTML nesting without a React DOM nesting warning.
- **Actual behavior:** DevTools reported that a `<div>` cannot be a descendant of a `<p>`. The displayed stack referenced `src/components/ui/badge.jsx` and `src/pages/ShiftReportForm.jsx` (around line 100 in the latter).
- **Steps to reproduce:** Open Shift Reports → New Shift Report; open the Edge DevTools Console; observe the warning.
- **Console/API error:** React warning only; no uncaught exception or failed API request was observed.
- **Screenshot:** Console warning observed in the interactive Edge session; no exportable screenshot path was exposed by Computer Use.
- **Status:** OPEN
