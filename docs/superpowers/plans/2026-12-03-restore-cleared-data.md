# Restore Cleared Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Clear All Data" saves a backup of the last clear, and admins can merge that backup back from a "Restore Data" dialog.

**Architecture:** Backup tables live in the same Postgres database. `DELETE /admin/clear-data` replaces the single backup and truncates in one transaction. Two new admin-only endpoints read and restore the backup. The dashboard (Phaser, `src/scenes/AdminDash.js`) gets a gold "Restore Data" link and a dialog in the existing admin dialog style.

**Tech Stack:** FastAPI + psycopg2 + Postgres; pytest against the throwaway `acctgame_test` DB (existing fixtures in `tests/backend/conftest.py`); Phaser 3 frontend.

**Spec:** `docs/superpowers/specs/2026-12-03-restore-cleared-data-design.md`

## Global Constraints
- **Admin only:** every endpoint here calls the existing `require_admin(request)` (401 "Not authenticated" / 403 "Admin access required").
- **One backup at a time:** at most one backup row exists. Clear deletes the previous backup, copies, then truncates, all in one transaction; any failure changes nothing.
- **Merge-back restore:**
  - Profiles: `ON CONFLICT (username) DO NOTHING`.
  - Games: re-inserted as new rows (new `id`) keeping `username, game, score, time_played, played_at`.
  - GM3 history: `ON CONFLICT (username, bank, question) DO NOTHING`.
  - One transaction. Afterwards set `restored_at = NOW()` and `restored_by = <admin userid>`.
- **Errors:**
  - Restoring twice: 409 "This backup was already restored".
  - Restoring with no backup: 404 "No backup to restore".
- **Exact UI copy:**
  - Link: `Restore Data`, gold `#dcc89f`, Jersey 10, placed left of `Clear All Data ⚠` in the top-right tab row.
  - Backup line: `Last cleared <Mon D, YYYY h:mm AM/PM> by <userid> — <N> students, <M> games`.
  - Already restored: `Restored <Mon D, YYYY h:mm AM/PM>`.
  - No backup: `No backup yet — one is saved each time you clear data.`
  - Restore confirm: `This adds the backed-up students and games back. Anything played since stays.`
  - Clear dialog: `This cannot be undone.` becomes `A backup is saved first; you can restore it from Restore Data.`, plus, when a backup exists, `This replaces the backup from <date>.`
- **Theme and existing behavior:**
  - Admin theme unchanged: dialog `#1a1a2e` with a gold border, title Jersey 10 28px, buttons `#7f1a02`/gold, Cancel `#333`, danger `#ff4444`.
  - `clearAllData`'s client-side fetch (credentials, ok/status checks) stays as is.
- **Git:** do not commit, and no Claude attribution.

## Review Focus
1. **Clear fails mid-way** (e.g. a DB error after the backup copy): no data is cleared and the previous backup is intact. Test: Task 1 `test_clear_failure_keeps_old_backup_and_data`.
2. **Restore after new play:** a new student and new games survive; a returning username keeps the current profile. Test: Task 1 `test_restore_merges_with_new_data`.
3. **Double restore** returns 409 and leaves no duplicate games. Test: Task 1 `test_restore_twice_409`.
4. **Clear with empty tables** still makes a (0, 0) backup and doesn't error. Test: Task 1 `test_clear_empty_makes_empty_backup`.
5. **Non-admin access** to backup GET, restore or clear: 401/403 with nothing changed. Test: Task 1 `test_backup_endpoints_admin_only`.

---

### Task 1: Backend: backup tables, clear-with-backup, read and restore endpoints

**Files:**
- Create: `src/backend/migrate_add_data_backups.sql` (idempotent; GRANTs to `game_app`)
- Modify: `src/backend/schema.sql` (tables + grants), `src/backend/main.py` (`clear_data` ~line 862 and the new endpoints next to it)
- Create: `tests/backend/test_backups_api.py` (reuse the session-cookie signing and client fixture pattern from `tests/backend/test_questions_api.py`; do not import `main` before the DATABASE_URL guard used there)
- Also make `tests/backend/conftest.py` load the new migration and truncate the new tables per test, if it doesn't already pick them up.

**Interfaces — Produces:**
- Tables:
  - `data_backups(id SERIAL PK, cleared_at TIMESTAMPTZ DEFAULT NOW(), cleared_by TEXT, profile_count INT NOT NULL, game_count INT NOT NULL, restored_at TIMESTAMPTZ, restored_by TEXT)`
  - `backup_player_profiles`, `backup_game_analytics`, `backup_gm3_question_history`: the live columns plus `backup_id INT NOT NULL REFERENCES data_backups(id) ON DELETE CASCADE`, with no unique constraints or live foreign keys.
- `GET /admin/backup` returns `{"backup": null}` or `{"backup": {"cleared_at": ISO8601, "cleared_by": str, "profile_count": int, "game_count": int, "restored_at": ISO8601|null, "restored_by": str|null}}`.
- `POST /admin/backup/restore` returns `{"status": "success", "restored_profiles": int, "restored_games": int}`, where `restored_profiles` counts profiles actually inserted (excluding conflicts). Errors are 404 or 409 as in the constraints.
- `DELETE /admin/clear-data` keeps its response `{"status":"success","message":"All data cleared"}`.

- [ ] **Step 1: Failing tests.** Each test checks the database state directly via the `conn` fixture:
  - `test_clear_creates_backup`: seed 2 profiles, 3 games and 1 gm3 row; clear as admin. Expect live tables empty, GET backup counts (2, 3), `cleared_by` == admin userid, `restored_at` null.
  - `test_second_clear_replaces_backup`: after a second clear there is exactly one `data_backups` row, and the backup tables hold only the second clear's rows.
  - `test_clear_empty_makes_empty_backup`: expect counts (0, 0).
  - `test_restore_merges_with_new_data`:
    1. Clear, then add a new profile `newkid` with 1 game, plus a profile with a username that was backed up, with a different first name.
    2. Restore.
    3. Expect: `newkid` and its game present; the backed-up games present with the original `played_at`; the conflicting username keeps the *current* first name; response counts are correct; GET shows `restored_at` set.
  - `test_restore_twice_409`: game count unchanged after the second attempt.
  - `test_restore_without_backup_404`.
  - `test_backup_endpoints_admin_only`: no cookie gives 401 and student gives 403, for GET backup, restore and clear; data unchanged.
  - `test_clear_failure_keeps_old_backup_and_data`:
    1. Make a backup with one clear, then seed new data.
    2. Force the next clear's TRUNCATE to fail, e.g. via a short-lived trigger or lock, or by monkeypatching the SQL the endpoint runs.
    3. Expect a 500, the new data still present, and the old backup row untouched.
- [ ] **Step 2:** Run `cd src/backend && .venv/bin/python -m pytest ../../tests/backend -v`; the new tests FAIL.
- [ ] **Step 3: Implement.** Use the existing pool pattern (`with conn:` + `try/finally putconn`).
  - **Clear**, all in one transaction:
    1. `DELETE FROM data_backups` (cascades)
    2. `INSERT INTO data_backups ... RETURNING id` with counts from `SELECT count(*)`
    3. `INSERT INTO backup_* SELECT <id>, ... FROM live`
    4. the existing TRUNCATE
  - **Restore:** lock the backup row with `SELECT ... FOR UPDATE` so concurrent restores can't both pass the 409 check.
- [ ] **Step 4:** Full backend suite passes, including the existing 20 tests. Then apply the migration to the local dev DB: `psql -h 127.0.0.1 -d leaderboard -v ON_ERROR_STOP=1 -f src/backend/migrate_add_data_backups.sql`. This is additive only and safe to re-run.

### Task 2: Dashboard: Restore Data link and dialog, Clear dialog copy

**Files:** Modify `src/scenes/AdminDash.js`. Optionally create `src/admin/backupFormat.js` + `.test.js` for the pure date and line formatting.

**Interfaces — Consumes:** Task 1's `GET /admin/backup` and `POST /admin/backup/restore`, both called with `credentials: "include"` through the scene's existing `this.apiBase`.

- [ ] **Step 1:** Pure helpers with Vitest tests (write the tests first):
  - `formatBackupLine(backup) -> string` gives the exact "Last cleared …" copy. Dates use `toLocaleString("en-US", {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit"})`.
  - `formatRestoredLine(backup) -> string` gives the exact "Restored …" copy.
  - `describeBackupError(status, detail) -> string`:
    - 401 → `Not authenticated – log in again`
    - 403 → `Admin access required`
    - 404 or 409 → `detail`
    - otherwise → `Restore failed – try again`
- [ ] **Step 2: Restore Data link** (gold, Jersey 10, same size as the red link, left of it with a gap, vertically aligned in the tab row). Clicking it opens a dialog styled like `showClearConfirm`.
  - Title: `Restore Data`.
  - Body: the backup line, the restored line, or the no-backup message, from GET.
  - Buttons: `Restore` (enabled only for an unrestored backup) and `Close`.
  - Restore opens a confirm step with the exact copy and `Cancel` / `Confirm Restore`.
  - On success: toast `✓ Data restored` (same style as the clear toast), close the dialog, and refetch the roster the same way `reloadAfterClear` does.
  - On error: show `describeBackupError` inline in red and keep the dialog open.
  - While the dialog is open: hide the DOM search box, and block clicks and wheel behind it.
- [ ] **Step 3: Clear dialog copy.** When the Clear confirmation opens, fetch GET backup. Show `A backup is saved first; you can restore it from Restore Data.`, plus `This replaces the backup from <date>.` when one exists. If the GET fails, show only the first sentence. Keep the dialog's layout and the `clearAllData` body unchanged.
- [ ] **Step 4:** `npm test` green; build succeeds; screenshots of:
  - the link
  - the dialog with no backup
  - the dialog after a clear. Do the clear against the local dev DB only with an admin session cookie signed with secret `"None"`, the local backend's default; the controller does this step if you cannot.
  - the restored state
