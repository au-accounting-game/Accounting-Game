# Admin Dashboard: Tabs + Student Roster Landing — Design

**Status:** approved by the user on 2026-12-03 ("go ahead" on the sketched layout).

## Intent
Opening the admin dashboard today shows only a title and a "Select Session / View ▼" dropdown that hides every view. The user wants the dashboard to open straight onto the data. Student data should be the landing view, narrowed by class or section from a dropdown, and the other pages should be one click away as tabs.

## Layout (approved sketch)
```
 [ Students ]  [ Top Scores ]  [ Answer Sheet ]        ← page tabs, always visible
 ─────────────────────────────────────────────────────────────
 Showing: [ All Students ▼ ]     [search…]               [CSV]
   Name ▲      Section            Game        Best Score   Time
 ─────────────────────────────────────────────────────────────
                 [ Return to Student View ]      Clear All Data ⚠
```
The "Showing" dropdown: `All Students`, then for each class `ACCT 2110 — all sections` followed by that class's sections (`Fall 2026 · 001`, …), then the same for ACCT 5110.

## Goals
- The dashboard opens on the full student roster (today's "All Students" view) with no extra click.
- The Showing dropdown narrows the roster to one class (all its sections) or one section. Search, sort and CSV apply to what's shown.
- Page tabs: **Students** (the roster), **Top Scores** (today's "Global Tops"), **Answer Sheet** (switches to the existing AdminAnswerSheet scene, which shows the same tab bar so you can switch back).
- Clear All Data moves to a small red footer link; the existing confirmation dialog stays.

## Non-goals / anti-goals
- No backend changes. The roster rows from `GET /stats/admin/all-students` already carry `section`; filtering is client-side.
- Don't change the table rendering, sorting, search or CSV mechanics, or the admin theme (colors, fonts).
- Failure must not hide navigation. If `/stats/sections/list` fails, the roster and tabs still work and only the dropdown shows an error. This fixes the old bug where a sections failure emptied the whole menu.

## Decisions
- Section codes like `2026F_ACCT2110_001` are shown as `Fall 2026 · 001` and grouped under `ACCT 2110`. Term letters: F → Fall, S → Spring, U → Summer; anything unparseable is shown as the raw code under "Other".
- A roster row's `section` may hold several comma-joined codes (multi-section students). The row matches a filter if any of its codes match.
- "ACCT 2110 — all sections" was added by Claude; the user's request mentioned seeing different classes.
- The tab bar is drawn in Phaser and matches the Answer Sheet's tab look: `#222222` inactive / `#333333` active, `"Jersey 10"`, gold text when active. AdminDash stays Phaser-drawn, as today.
- The per-section endpoint (`/stats/section/{id}`) is no longer used by the dashboard. The roster view covers it, minus the section view's "Bottom" score column, which the roster adds to stay at parity.

## Approaches considered
1. **Client-side filter on the roster (chosen).** One fetch, one consistent table, no backend work.
2. Keep calling `/stats/section/{id}` per section. Rejected: it has a different column set, and there's no endpoint for a whole class.
3. A new backend endpoint per class. Rejected: unneeded, since the data is already in the roster.
