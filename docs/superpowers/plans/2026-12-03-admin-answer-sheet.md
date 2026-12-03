# Admin Answer Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "Answer Sheet" page to the admin dashboard where an admin can browse every game's questions with their correct answers, and add, edit, and delete them, with the games playing from those edited questions.

**Architecture:** Questions move from the bundled spreadsheet (`public/assets/AccountingElements.xlsx`) into a new Postgres table `game_questions`, filled once by a seed script that reads the spreadsheet. The FastAPI backend exposes public read endpoints and admin-only write endpoints. The games load questions from the API and fall back to the spreadsheet when the API is unreachable or the bank is empty. The admin page is a new Phaser scene that mounts a plain HTML panel over the canvas for the table and forms.

**Tech Stack:** FastAPI + psycopg2 + Postgres (backend), openpyxl (seed), pytest + httpx TestClient (backend tests), Phaser 3 + Vite (frontend), Vitest (new; pure-logic frontend tests).

**Spec:** No written spec. Source of truth is the user's request in the 2026-12-03 session: *"a page in the admin where you can look at each game's questions and answers, add in add question option, add in delete and edit as well"*, plus the decision **"Database (Recommended)"**: edits are stored in Postgres, go live for students right away, survive redeploys, and games fall back to the spreadsheet if the API is down.

## Global Constraints

- Write endpoints require the same check as `DELETE /admin/clear-data`: session `userid` present (else 401 "Not authenticated"), session `role == "admin"` (else 403 "Admin access required").
- Read endpoints (`GET /questions/...`) are public; the games call them without logging in. The answers are already public today in the bundled spreadsheet.
- Every frontend API call uses the existing base URL rule: `http://localhost:8000` on localhost/127.0.0.1, else `https://accounting-game.cse.eng.auburn.edu/api`. Write calls pass `credentials: "include"`.
- Point values keep their current meaning: green `92D050` = 100, yellow `FFFF00` = 200, orange `FFC000` = 300, anything else = 100.
- The spreadsheet stays in the repo and in the build as the fallback. Do not delete it or the existing parsing code paths.
- Do not commit. The user reviews and asks for commits explicitly. No Claude/Co-Authored-By lines in any commit message.
- The Answer Sheet must look like part of the existing admin dashboard (`src/scenes/AdminDash.js`). Use the **Admin Theme** table below; no new colors or fonts.

## Admin Theme (copied from `AdminDash.js`)

The panel is HTML over the canvas, so each Phaser style becomes the CSS equivalent. Put these values as constants at the top of `answerSheetPanel.js`.

| Element | Existing source in `AdminDash.js` | Value |
|---|---|---|
| Page background | `create()` rectangle | `#550000` |
| Page title | "ADMIN" text | `"Jersey 10", sans-serif` 48px `#dcc89f`, centered at y=40. The new title is "ANSWER SHEET" |
| Buttons (Add, Save, Edit, Back) | `createSmallBtn` | `"Jersey 10"` 18px, text `#dcc89f`, background `#7f1a02`, padding `4px 8px`, no border, pointer cursor |
| Bank tabs | dropdown button / options | `"Jersey 10"` 18–20px, `#333333` (active) / `#222222` (inactive), text `#dcc89f` active / `#ffffff` inactive, 40px tall |
| Table header | `renderCurrentTable` header | `Courier` 14px bold, `#a89572`; active/sorted column `#dcc89f` |
| Table cells | `renderCurrentTable` rows | `Courier` 14px `#ffffff`; every other row has background `rgba(255,255,255,0.06)` |
| Empty / count text | `emptyMsg` | `Courier` 14px `#dcc89f` |
| Search box | `createSearchBox` | background `#eadbb7`, `3px solid #7f1a02`, radius 8px, text `#6b2a12`, `"Jersey 10"` 16px, padding `4px 8px` |
| Form inputs, selects, textarea | same as search box | same as search box |
| Dialogs (Add/Edit form, Delete confirm) | `showClearConfirm` | full-screen backdrop `rgba(0,0,0,0.7)`; box `#1a1a2e` with `2px solid #dcc89f`; title `"Jersey 10"` 28px; body `"Jersey 10"` 16px `#ffffff` |
| Delete dialog | `showClearConfirm` | title "⚠ Delete Question?" in `#ff4444`; Cancel button background `#333`; confirm button "Confirm Delete" background `#7b241c`, text `#ffffff` |
| Delete action in rows / error text | "Clear All Data" option | `#ff4444` |
| Success toast | `clearAllData` success | "✓ Question saved" / "✓ Question deleted", `"Jersey 10"` 24px `#00ff00` on `#1a1a2e`, padding 12px, centered, removed after 2000 ms |
| Footer | `create()` footer | 1px line `rgba(220,200,159,0.4)` at height−55; button "Return to Admin" centered at height−25 → `AdminDash` |

## Question Banks (fixed list)

One bank per question set a game actually plays. `bank` is the key used in the table, the API, and the code.

| bank | Label shown in admin | Seeded from sheet | kind | answer JSON |
|---|---|---|---|---|
| `normal-balance` | Normal Balance (Debit/Credit) | `Normal Balance - All` | `term` | `{"category": "Debits"\|"Credits", "points": 100\|200\|300}` |
| `five-elements` | 5 Elements | `All` | `term` | `{"category": <one of 5 below>, "points": ...}` |
| `normal-balance-2110` | Normal Balance – ACCT 2110 | `Normal Balance-2110` | `term` | as `normal-balance` |
| `five-elements-2110` | 5 Elements – ACCT 2110 | `5 Elements - 2110` | `term` | as `five-elements` |
| `equation-easy` | Accounting Equation – Easy | `A=L+SE - Easy` (col F question, col K answer, from row 4) | `number` | `{"value": "1500"}` (digits only) |
| `effects-medium` | Effect of Transactions – Medium | `A=L+SE - Medium` (col G question, C/D/E/F answers, from row 4) | `sign` | `{"Asset": s, "Liability": s, "SE": s, "NI": s}`, s ∈ `"+"`, `"-"`, `"No Effect"` |
| `effects-hard` | Accounting Equation – Hard | `A=L+SE - Hard` (same columns as Medium) | `code` | `{"Asset": c, "Liability": c, "SE": c, "NI": c}`, c ∈ `"U"`, `"O"`, `"NE"` |

The five-element categories are exactly `Assets`, `Liabilities`, `Stockholders Equity`, `Expenses/Losses`, `Revenues/Gains` (the strings `MainScene.js` already uses). The 2110 tutorial sheets are not seeded. In tutorial mode the game shows `"<term> - <category>"` built from the normal 2110 bank, so editing a 2110 term updates its tutorial too. `GM3Effects` (no Net Income) uses `effects-medium` and ignores `NI`, as it does today.

## Review Focus

1. **Bank is empty or the API is down when a game starts:** the game still plays from the spreadsheet with no error. Test: Task 3 `questionsToTermColumns([])` returns `null`, and `fetchBank` resolves `null` when `fetch` rejects or returns 500.
2. **Admin's session expires mid-edit:** the save shows "Not authenticated – log in again" and keeps what they typed. Test: Task 5 `describeSaveError(401)` message.
3. **Duplicate question text within a bank** (e.g. adding "Cash" twice to 5 Elements): rejected with 409 "Question already exists in this bank". Test: Task 2 `test_create_duplicate_returns_409`.
4. **Text with apostrophes, `$`, commas, or `<script>`** (e.g. "Stockholder's Equity", "$1,200"): stored verbatim and shown as text, never as HTML. Tests: Task 2 `test_create_keeps_text_verbatim`; Task 5 renders with `textContent` only (no `innerHTML` with data).
5. **Whitespace-only or blank question text, or an answer value not allowed for the bank's kind:** rejected with 422 and the reason. Tests: Task 2 `test_create_rejects_blank_prompt` and `test_create_rejects_bad_answer`.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/backend/question_banks.py` (new) | The bank table above as data, plus `validate_answer(bank, answer) -> dict` |
| `src/backend/main.py` (modify) | `require_admin(request)` helper; question endpoints; `clear_data` reuses `require_admin` |
| `src/backend/schema.sql` (modify) + `src/backend/migrate_add_game_questions.sql` (new) | `game_questions` table + grants |
| `src/backend/seed_questions.py` (new) | Spreadsheet → table, run once per environment |
| `src/backend/requirements-dev.txt` (new) | `pytest`, `httpx` |
| `tests/backend/conftest.py`, `tests/backend/test_*.py` (new) | Backend tests against a throwaway Postgres DB |
| `src/questions/api.js` (new) | `apiBase()`, `fetchBank()`, admin write calls |
| `src/questions/convert.js` (new) | API rows → the shapes each game already uses |
| `src/questions/convert.test.js` (new) | Vitest tests for `convert.js` |
| `src/preloader.js`, `src/scenes/MainScene.js`, `src/scenes/GM3Level1.js`, `GM3Level2.js`, `GM3Level3.js` (modify) | Use API questions, fall back to spreadsheet |
| `src/admin/answerSheetPanel.js` (new) | HTML panel: bank picker, table, add/edit/delete forms |
| `src/scenes/AdminAnswerSheet.js` (new) + `src/main.js` + `src/scenes/AdminDash.js` (modify) | Scene that mounts the panel; dropdown entry to open it |

---

### Task 1: Table, bank definitions, and seed script

**Files:**
- Create: `src/backend/question_banks.py`, `src/backend/seed_questions.py`, `src/backend/migrate_add_game_questions.sql`, `src/backend/requirements-dev.txt`, `tests/backend/conftest.py`, `tests/backend/test_seed.py`
- Modify: `src/backend/schema.sql` (add table after `gm3_question_history`, grants in the grants block)

**Interfaces:**
- Produces:
  - Table `public.game_questions(id SERIAL PK, bank TEXT NOT NULL, prompt TEXT NOT NULL, answer JSONB NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ DEFAULT NOW(), UNIQUE(bank, prompt))`, index on `(bank, sort_order)`.
  - `question_banks.BANKS: dict[str, dict]`, each `{"label": str, "kind": "term"|"number"|"sign"|"code", "categories": list[str]}` (`categories` empty for non-term kinds); key order = admin display order.
  - `question_banks.validate_answer(bank: str, answer: dict) -> dict` returns the normalized answer, or raises `ValueError(reason)`.
  - `seed_questions.seed(conn, xlsx_path: str, force: bool = False) -> dict[str, int]` returns rows inserted per bank. It skips any bank that already has rows unless `force` is true (then it deletes and reseeds that bank). CLI: `python seed_questions.py [--force]` using `DATABASE_URL` and `../../public/assets/AccountingElements.xlsx`.
  - Test fixture `db_url` (session-scoped): creates database `acctgame_test` on the server in `TEST_PG_ADMIN_URL` (default `postgresql://127.0.0.1:5432/postgres`), loads `schema.sql` lines for tables only (skip `CREATE ROLE`, `CREATE DATABASE`, `\connect`, `GRANT`, `ALTER DEFAULT PRIVILEGES`) plus migrations, and drops it at session end. Fixture `conn` truncates all tables before each test.

- [ ] **Step 1: Write failing tests** in `tests/backend/test_seed.py`:
  - `test_seed_counts_match_spreadsheet`: after `seed(conn, XLSX)`, every key in `BANKS` has > 0 rows; `normal-balance` count equals the non-blank cells under row 1 of sheet `Normal Balance - All`.
  - `test_seed_term_points_from_color`: the `five-elements` row with prompt `"Accounts Receivable"` has answer `{"category": "Assets", "points": 100}`; prompt `"Accumulated Depletion"` has points `200`.
  - `test_seed_equation_easy`: the row whose prompt starts `"Tigers Unlimited has a $1,000 mortgage"` has answer `{"value": "1500"}`.
  - `test_seed_effects_codes`: every `effects-hard` answer value is in `{"U","O","NE"}`, every `effects-medium` value in `{"+","-","No Effect"}`, and both have keys exactly `Asset, Liability, SE, NI`.
  - `test_seed_skips_existing_bank`: seeding twice returns `0` for every bank the second time; with `force=True` counts match the first run.
  - `test_validate_answer_rejects`: `validate_answer("five-elements", {"category": "Cash", "points": 100})` and `validate_answer("effects-hard", {"Asset": "+", ...})` raise `ValueError`; `validate_answer("normal-balance", {"category": "Debits"})` returns points `100`.
- [ ] **Step 2: Run** `cd src/backend && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest ../../tests/backend/test_seed.py -v`. Expected: FAIL (`ModuleNotFoundError: question_banks`).
- [ ] **Step 3: Implement** the migration SQL (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` plus `GRANT SELECT, INSERT, UPDATE, DELETE` on the table and its sequence to `game_app`, so it is safe to re-run), `question_banks.py`, and `seed_questions.py`. The seed reuses the parsing rules from `MainScene.readTermColumns` (header row 1, trimmed non-blank cells, fill color → points), `GM3Level1` (F/K from row 4, digits only, stop after 10 blank rows), and `GM3Level2`/`GM3Level3` (`normalizeSign`/`normalizeCode`, ported exactly). `sort_order` = spreadsheet reading order. Number answers keep digits only. `validate_answer` also fills a missing `points` with `100`. Insert with `ON CONFLICT (bank, prompt) DO NOTHING`, because the sheets contain a few duplicate terms.
- [ ] **Step 4: Run** the same pytest command. Expected: 6 passed.

### Task 2: Question API

**Files:**
- Modify: `src/backend/main.py` (add `require_admin` near the top-level helpers; endpoints after `clear_data`; change `clear_data` to call `require_admin`)
- Test: `tests/backend/test_questions_api.py`

**Interfaces:**
- Consumes: `BANKS`, `validate_answer` (Task 1); `db_url`/`conn` fixtures.
- Produces (all JSON; question object = `{"id": int, "bank": str, "prompt": str, "answer": dict, "sort_order": int}`):
  - `require_admin(request: Request) -> str` returns the userid, or raises 401/403 with the Global Constraints messages.
  - `GET /questions/banks` → `[{"bank", "label", "kind", "categories", "count"}]` in `BANKS` order.
  - `GET /questions/{bank}` → `[question]` ordered by `sort_order, id`. Unknown bank → 404 "Unknown question bank".
  - `POST /admin/questions/{bank}` body `{"prompt": str, "answer": dict}` → 201 + question; `sort_order` = current max + 1.
  - `PUT /admin/questions/{id}` body `{"prompt": str, "answer": dict}` → 200 + question; missing id → 404 "Question not found".
  - `DELETE /admin/questions/{id}` → `{"status": "success"}`; missing id → 404.
  - Errors: blank/whitespace prompt → 422 "Question text is required"; `ValueError` from `validate_answer` → 422 with its message; unique violation → 409 "Question already exists in this bank". Prompt is `.strip()`-ed before saving.

- [ ] **Step 1: Write failing tests.** Make the TestClient with `DATABASE_URL` pointed at `db_url`, and sign session cookies with `itsdangerous.TimestampSigner(SESSION_SECRET)` over base64 JSON, the way Starlette's `SessionMiddleware` does. Tests:
  - `test_banks_lists_all_with_counts`
  - `test_get_bank_ordered`
  - `test_get_unknown_bank_404`
  - `test_write_requires_login` (POST/PUT/DELETE with no cookie → 401)
  - `test_write_requires_admin` (role `professor` → 403, nothing changed)
  - `test_create_then_get` (admin POST `{"prompt": "Prepaid Rent", "answer": {"category": "Assets", "points": 200}}` → 201, appears last in GET)
  - `test_create_duplicate_returns_409`
  - `test_create_keeps_text_verbatim` (prompt `"Stockholder's <b>Equity</b> $1,200"` round-trips unchanged)
  - `test_create_rejects_blank_prompt` (`"   "` → 422)
  - `test_create_rejects_bad_answer` (`effects-hard` with `"Asset": "+"` → 422)
  - `test_update_changes_answer`
  - `test_update_missing_404`
  - `test_delete_removes`
  - `test_clear_data_still_admin_only` (regression for the existing endpoint: student → 403)
- [ ] **Step 2: Run** `.venv/bin/python -m pytest ../../tests/backend -v`. Expected: the new tests FAIL with 404s; Task 1 tests pass.
- [ ] **Step 3: Implement** in `main.py` with the existing `pool.getconn()` / `try … finally pool.putconn(conn)` pattern. Use `psycopg2.extras.Json` for the `answer` writes. Catch `psycopg2.errors.UniqueViolation` for 409.
- [ ] **Step 4: Run** the pytest command. Expected: all pass.

### Task 3: Frontend question client and converters (+ Vitest)

**Files:**
- Create: `src/questions/api.js`, `src/questions/convert.js`, `src/questions/convert.test.js`
- Modify: `package.json` (devDependency `vitest`, script `"test": "vitest run"`)

**Interfaces:**
- Consumes: the Task 2 endpoints.
- Produces:
  - `api.js`: `apiBase(): string`; `fetchBank(bank: string): Promise<Question[] | null>` (`null` on network error, non-2xx, or empty array); `fetchBanks(): Promise<BankInfo[]>`; `createQuestion(bank, {prompt, answer})`, `updateQuestion(id, {prompt, answer})`, `deleteQuestion(id)`. The three writes return the parsed JSON or throw `ApiError {status: number, message: string}`, where `message` is the response's `detail`.
  - `convert.js`:
    - `questionsToTermColumns(rows, {tutorial = false} = {}) -> {[category]: [{name, points}]} | null` (`null` when `rows` is empty or null; tutorial names are `` `${prompt} - ${category}` ``).
    - `questionsToEasyRows(rows) -> [{question, correctAnswer}]`.
    - `questionsToEffectRows(rows, {withNetIncome}) -> [{question, correct: {Asset, Liability, SE[, NI]}}]`.

- [ ] **Step 1: Write failing tests** in `convert.test.js`:
  - Term rows `[{prompt:"Cash",answer:{category:"Assets",points:100}},{prompt:"Accrued Rent",answer:{category:"Liabilities",points:200}}]` → `{Assets:[{name:"Cash",points:100}], Liabilities:[{name:"Accrued Rent",points:200}]}`.
  - With `{tutorial:true}`, the first name is `"Cash - Assets"`.
  - `questionsToTermColumns([])` and `(null)` → `null`.
  - The easy row maps `answer.value` to `correctAnswer`.
  - Effects with `withNetIncome:false` has no `NI` key; with `true` it keeps `NI`.
  - `fetchBank` with `globalThis.fetch` stubbed (`vi.stubGlobal`) to reject → `null`; to return status 500 → `null`; to return `[]` → `null`.
- [ ] **Step 2: Run** `npm install -D vitest && npm test`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `convert.js` and `api.js`.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.

### Task 4: Games read from the API with spreadsheet fallback

**Files:**
- Modify: `src/preloader.js` (`create()`), `src/scenes/MainScene.js` (`termSource()` around line 387), `src/scenes/GM3Level1.js`, `GM3Level2.js`, `GM3Level3.js` (`buildLevel()` parse sections)
- Test: extend `src/questions/convert.test.js`

**Interfaces:**
- Consumes: `fetchBank`, the converters (Task 3).
- Produces: registry key `"questionBanks"`, a `{[bank]: Question[] | null}` object the Preloader fills for the four term banks without blocking startup (it starts the requests and writes each result as it arrives).
- Bank choice: `MainScene` maps `(course, game_key)` → `default/game1` → `normal-balance`, `default/game2` → `five-elements`, `ACCT 2110/game1` → `normal-balance-2110`, `ACCT 2110/game2` → `five-elements-2110`. The `mix` weights stay in `TERM_SOURCES`. GM3 levels `await fetchBank("equation-easy" | "effects-medium" | "effects-hard")` inside `buildLevel()` before the spreadsheet parse.

- [ ] **Step 1: Write a failing test** `termColumnsFor(bankRows, sheetColumns)` (new export in `convert.js`): it returns the converted bank when that is non-null, otherwise `sheetColumns`. Cover both cases.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `termColumnsFor`, then wire `termSource()` to use `termColumnsFor(registry.questionBanks?.[bank], <existing readTermColumns result>)`, keeping the tutorial flag. In each GM3 level: `const apiRows = await fetchBank(...)`; if non-null, use the converter output as `rows`; otherwise run the existing spreadsheet code unchanged. Then continue to `orderByRecency` as now.
- [ ] **Step 4: Run** `npm test`. Expected: pass.
- [ ] **Step 5: Manual check** with both servers running and the DB seeded (`cd src/backend && .venv/bin/python seed_questions.py`):
  1. Via the API (an admin cookie, or the Task 5 page once built), change `five-elements` "Cash" to points 300.
  2. Play 5 Elements at `localhost:5173`. A Cash ball awards 300.
  3. Stop the backend and play again. The game starts from the spreadsheet with no error.

### Task 5: Admin Answer Sheet page

**Files:**
- Create: `src/admin/answerSheetPanel.js`, `src/scenes/AdminAnswerSheet.js`
- Modify: `src/main.js` (register `AdminAnswerSheet` after `AdminDash`), `src/scenes/AdminDash.js` (dropdown item `{label: "Answer Sheet", action: () => this.scene.start("AdminAnswerSheet")}` placed before "Clear All Data")
- Test: `src/admin/answerSheetPanel.test.js`

**Interfaces:**
- Consumes: `fetchBanks`, `fetchBank`, `createQuestion`, `updateQuestion`, `deleteQuestion`, `ApiError` (Task 3).
- Produces:
  - `mountAnswerSheet(parent: HTMLElement, {onBack: () => void}) -> () => void` builds the panel and returns an unmount function.
  - `describeSaveError(status: number, message: string) -> string`: 401 → `"Not authenticated – log in again"`, 403 → `"Admin access required"`, 409/422 → `message`, otherwise `"Save failed – try again"`.
  - Scene `"AdminAnswerSheet"`: `create()` draws the admin background and title "ANSWER SHEET", mounts the panel in a fixed-position `div` over the canvas, and unmounts it on the scene's `shutdown` event. "Back" goes to `AdminDash`.

Panel behavior:
- **Bank picker:** one tab per bank, label plus count, from `fetchBanks()`.
- **Table:** a search box filters on question text. Columns: `#`, Question, Correct answer, Points (term banks only), Edit, Delete.
  - Term answers show the category.
  - Number answers show the value.
  - Effect answers show `A: + · L: No Effect · SE: + · NI: +`.
- **Add / Edit form** (same form; Edit pre-fills it):
  - Question is a textarea for number/effect banks and a text input for term banks.
  - The answer control matches the bank's `kind`: a category `<select>` plus a points `<select>` (100/200/300); a number input; or four `<select>`s with the allowed values.
  - Save calls create/update and refreshes the table and count. On error it shows `describeSaveError(...)` inline and keeps the form filled.
- **Delete:** the themed Delete dialog (see Admin Theme) with the body text "Students will stop seeing this question right away.\nThis cannot be undone." and the question text below it. Confirm calls `deleteQuestion`, shows the success toast, and refreshes. Do not use the browser's `confirm()`.
- Keyboard events inside the panel call `stopPropagation()`, as `createSearchBox` does, so Phaser key bindings don't fire while typing.
- All data is written with `textContent` or `.value`, never `innerHTML`.
- **Styling:** every element uses the **Admin Theme** table values. The Add/Edit form opens in the themed dialog box.
- **Page layout:** title at the top, bank tabs at y≈100 in place of the dropdown, search box at the left as in `AdminDash`, the table scrolling between the tabs and the footer, and the footer as described.

- [ ] **Step 1: Write failing tests** for `describeSaveError`: each of 401, 403, 409 (message passthrough), 422 (message passthrough), and 500.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the panel, the scene, the registration, and the dropdown entry.
- [ ] **Step 4: Run** `npm test`. Expected: pass.
- [ ] **Step 5: Manual check** at `http://localhost:5173/?scene=AdminAnswerSheet` with the backend running and seeded:
  1. All 7 tabs show counts. Put the page next to `?scene=AdminDash`: the same background, title font, button style, table font, and dialog style.
  2. Search "Cash" filters the table.
  3. Add `Prepaid Rent → Assets, 200`. It appears and the count goes up.
  4. Edit it to 300.
  5. Delete it.
  6. Every write shows "Not authenticated – log in again" when there's no admin session. To exercise success locally, set an admin session cookie as in Task 2's tests.

### Task 6: Deploy notes

**Files:**
- Modify: `deploy_script.sh` (before the backend restart: `psql "$DATABASE_URL" -f src/backend/migrate_add_game_questions.sql`, which is re-runnable, then `python seed_questions.py`, which skips banks that already have rows)
- Modify: `README.md` (a "Question bank" section with the seed and `--force` reseed commands, and a warning that `--force` discards admin edits for that bank)

- [ ] **Step 1:** Run the migration and seed against the local `leaderboard` DB twice. Expected: the second run inserts 0 rows in every bank.
- [ ] **Step 2:** Run `bash -n deploy_script.sh`. Expected: no output.
