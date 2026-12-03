# Admin Dashboard Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin dashboard opens straight onto the student roster, which a "Showing" dropdown narrows by class or section. Page tabs (Students / Top Scores / Answer Sheet) replace the old all-in-one dropdown.

**Architecture:** Pure helpers parse section codes, build the dropdown options and filter roster rows client-side; Vitest covers them. `AdminDash.js` (Phaser) is reworked around a tab bar and the roster. `AdminAnswerSheet` (an HTML overlay) shows the same tabs from a shared page list, and navigation between the two scenes passes the wanted view in scene data.

**Tech Stack:** Phaser 3 + Vite, Vitest. No backend changes.

**Spec:** `docs/superpowers/specs/2026-12-03-admin-dashboard-tabs-design.md`

## Global Constraints
- No backend changes. Roster data comes from `GET /stats/admin/all-students` (rows: `{name, game, avg, top, bottom, section, total_time, rounds}`), sections from `GET /stats/sections/list` (array of codes like `"2026F_ACCT2110_001"`), and top scores from `GET /stats/admin/global-tops`.
- Admin theme unchanged:
  - background `#550000`, gold `#dcc89f`, muted `#a89572`, button `#7f1a02`
  - tabs `#222222` inactive / `#333333` active
  - `"Jersey 10", sans-serif` for UI text, Courier 14px for table text, danger `#ff4444`
- Tab labels exactly: `Students`, `Top Scores`, `Answer Sheet`. Dropdown first option exactly `All Students`; class option format `ACCT 2110 — all sections` (em dash); section format `Fall 2026 · 001` (middle dot).
- Term letters: `F` → `Fall`, `S` → `Spring`, `U` → `Summer`. Unparseable codes appear under `Other` with the raw code as their label.
- Keep the existing table rendering, search, sort, CSV and Clear All Data confirmation behavior.
- Game stage is 960×540. Neither page keeps its big 48px title: the tab bar takes the top row (y≈28, 32px tall) on both pages.
- Do not commit. No Claude attribution anywhere.

## Review Focus
1. **Multi-section students:** `section` like `"2026F_ACCT2110_001,2026S_ACCT5110_002"` shows under each matching section and both classes. Test: Task 1 `rowMatchesFilter` multi-section cases.
2. **Sections endpoint fails:** the roster, tabs and search still work; the dropdown shows only `All Students` plus an inline error. Test: Task 1 `buildShowingOptions([])` returns just All Students; Task 2 manual check with the endpoint failing.
3. **Unknown or odd section codes** (e.g. `"TEST"`, `"2026X_ACCT2110_1"`): they never crash and are grouped under `Other`. Test: Task 1 `parseSectionCode`.
4. **A filter that matches nobody:** the table shows the empty message and CSV exports headers only. Covered by existing renderCurrentTable/CSV behavior; Task 2 manual check.
5. **Coming back from the Answer Sheet to Top Scores:** AdminDash opens on that tab, not Students. Test: Task 1 `ADMIN_PAGES` lookup; Task 3 manual check.

---

### Task 1: Pure helpers (sections, dropdown options, filtering, page list)

**Files:**
- Create: `src/admin/rosterFilters.js`, `src/admin/rosterFilters.test.js`, `src/admin/adminPages.js`

**Interfaces — Produces:**
- `parseSectionCode(code: string) -> { code, course: string|null, term: string|null, number: string|null, label: string }`:
  - `"2026F_ACCT2110_001"` → `{course:"ACCT 2110", term:"Fall 2026", number:"001", label:"Fall 2026 · 001"}`
  - unparseable → `course:null, label: code`
- `buildShowingOptions(sectionCodes: string[]) -> Array<{ key: string, label: string, indent: boolean }>`:
  - First `{key:"all", label:"All Students", indent:false}`.
  - Then for each course in ascending order (`ACCT 2110` before `ACCT 5110`): `{key:"course:ACCT 2110", label:"ACCT 2110 — all sections", indent:false}`, followed by its sections `{key:"section:<code>", label, indent:true}`, ordered newest term first (year desc, then Fall > Summer > Spring), then by number.
  - Finally, if any codes are unparseable: `{key:"course:Other", label:"Other", indent:false}` plus those sections.
  - Duplicate codes are ignored.
- `rowMatchesFilter(row: {section:string}, key: string) -> boolean`:
  - `"all"` → true.
  - `"course:X"` → any of the row's comma-separated codes parses to course X; `Other` matches unparseable codes.
  - `"section:C"` → any code equals C after trimming.
  - Unknown key → true.
- `labelForFilter(key, options) -> string`: the option's label, or `"All Students"`.
- `adminPages.js`: `export const ADMIN_PAGES = [{key:"students", label:"Students", scene:"AdminDash"}, {key:"top", label:"Top Scores", scene:"AdminDash"}, {key:"answers", label:"Answer Sheet", scene:"AdminAnswerSheet"}]`. Navigation convention: `scene.start(page.scene, { view: page.key })`.

- [ ] **Step 1:** Write the failing tests:
  - parse: Fall, Spring and Summer examples; `"TEST"` → course null with label `"TEST"`; `"2026X_ACCT2110_1"` → course null.
  - options: the order, labels and indents for the 5 real codes `["2026F_ACCT2110_001","2026F_ACCT5110_001","2026F_ACCT5110_006","2026S_ACCT2110_001","2026S_ACCT5110_002"]`:
    ```
    All Students
    ACCT 2110 — all sections
      Fall 2026 · 001
      Spring 2026 · 001
    ACCT 5110 — all sections
      Fall 2026 · 001
      Fall 2026 · 006
      Spring 2026 · 002
    ```
  - `buildShowingOptions([])` → just All Students. A duplicate code appears once. An odd code adds an `Other` group last.
  - match: all; course; section; multi-section row `"2026F_ACCT2110_001,2026S_ACCT5110_002"` matches `course:ACCT 2110`, `course:ACCT 5110` and both sections, but not `section:2026F_ACCT5110_006`; whitespace around the commas; unknown key → true.
- [ ] **Step 2:** `npm test` → new tests FAIL (module missing).
- [ ] **Step 3:** Implement. No DOM or Phaser imports, since Vitest runs in node.
- [ ] **Step 4:** `npm test` → all pass.

### Task 2: AdminDash rework (Phaser)

**Files:** Modify `src/scenes/AdminDash.js`. Remove `createDropdown`/`toggleDropdown` and the per-section `buildSectionTableConfig` path. Keep `renderCurrentTable`, `getFilteredSortedRows`, `exportCurrentTableToCsv`, `createSearchBox`, `showClearConfirm`, `clearAllData` and the scrolling.

**Interfaces — Consumes:** Task 1's `buildShowingOptions`, `rowMatchesFilter`, `labelForFilter`, `ADMIN_PAGES`.

**Behavior:**
- **`init(data)`:**
  - `this.view = data?.view === "top" ? "top" : "students"`.
  - `this.showing = localStorage "admin_showing"`, or `"all"` if that's missing (read inside functions only).
- **Tab bar:** a row of 3 Phaser tabs at y≈28, centered, 32px tall, 18px Jersey 10.
  - Active tab: `#333333` with gold text. Inactive tabs: `#222222` with white text.
  - Students/Top Scores switch the view in place. Answer Sheet runs `scene.start("AdminAnswerSheet", {view:"answers"})`.
- **Students view:**
  - Fetch the roster once per scene visit and the sections list in parallel.
  - Toolbar row (y≈75): `Showing:` label, then a dropdown button showing `labelForFilter(showing) ▼`, then the search box, then the CSV button at the right.
  - The dropdown opens a scrollable option list styled like the old one (`#222222` rows, 40px tall). Indented options are offset 16px. Picking one stores `admin_showing`, filters rows with `rowMatchesFilter` and re-renders. Search and sort are kept.
  - The table header line reads `--- <filter label> (<N> students) ---`.
  - Columns are the existing All Students columns, plus a `Bottom` column (`s.bottom`) after Top. Widths may shrink so the table still fits 960px.
  - If the sections fetch fails, the dropdown holds only All Students plus a red line `Couldn't load sections`, and the roster still renders.
  - If the roster fetch fails, show a red `Couldn't load students` line plus a `Retry` button instead of failing silently in the console.
- **Top Scores view:** today's Global Tops table, unchanged. The Showing dropdown is hidden in this view; search and CSV stay.
- **Footer:** `Return to Student View` centered as today, plus a small `Clear All Data ⚠` text link in `#ff4444` at the bottom-right that opens the existing confirmation.
- **Old navigation removed:** the old `X` close button and the dropdown are gone.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** Run `npm test` (still green) and `npx vite build --outDir <scratch>` (succeeds).
- [ ] **Step 3:** Manual screenshots at `?scene=AdminDash`:
  - the Students default view
  - the dropdown open
  - filtered to `ACCT 2110 — all sections`, then to one section
  - the Top Scores tab
  - with the sections endpoint failing (stub `fetch` via the screenshot helper's JS arg)
  - a filter with no matching students

### Task 3: Answer Sheet page tabs

**Files:** Modify `src/scenes/AdminAnswerSheet.js` (drop the 48px "ANSWER SHEET" title) and `src/admin/answerSheetPanel.js` (render the page tab bar as the panel's first row, using the existing `.as-tab` styles with Answer Sheet active; move the rest of the layout up into the freed space).

**Interfaces — Consumes:** `ADMIN_PAGES`. `mountAnswerSheet(parent, { onBack, onNavigate })`, where `onNavigate(page)` is called with an `ADMIN_PAGES` entry. The scene implements it as `this.scene.start(page.scene, { view: page.key })`. Clicking the active tab does nothing.

- [ ] **Step 1:** Implement. Keyboard isolation, textContent-only rendering and the no-top-level-DOM rule still hold.
- [ ] **Step 2:** `npm test` green; build succeeds.
- [ ] **Step 3:** Manual screenshots:
  - `?scene=AdminAnswerSheet` with the tabs showing
  - clicking Top Scores lands on AdminDash with Top Scores active
  - clicking Students lands on the roster
  - the Answer Sheet tab from AdminDash comes back here
