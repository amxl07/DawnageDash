# Figma Make prototype, running plan: read-only reference copy

**Copied on:** 2026-12-28, from the owner's Figma Make file. React and CSS for the web, with made-up people and numbers.

**What is new in it:** the running plan. The rest is the older prototype in `../figma-make/`, which also has the logos and the photo.
- `src/App.tsx`, lines 847 to 1057: `RunButton`, `RunChip`, `RunChoices`, `RunHeading`, `RunCard`, `RunningOverview`, `RunRows`, `RunDetail`, `RunLogger`, `RunSummary`; and the run card on Home (`runningToday`).
- `src/index.css`: the classes that start with `run-`.

**Screens** (390 px wide, light):

| Picture | Shows |
|---|---|
| `r1-home` | Home with today's run |
| `r2-strength` | Training, Strength, with the new switch |
| `r3-running`, `r4-running-lower` | Training, Running: the plan, the weeks and the runs |
| `r9-week3` | Another week opened |
| `r5-detail` | One run before it is logged |
| `r6-log`, `r7-log-pain` | Log run. The right side is cut off in the prototype itself: its effort row is too wide |
| `r8-saved` | The run after it was logged |

**Rules:**
- **Do not edit, and never import it from the app.** The app's screens re-create it by hand with `mobile/src/design`.
- **Where the app differs on purpose:** the table in `docs/superpowers/plans/2026-12-28-running-plan-2-client.md`.
