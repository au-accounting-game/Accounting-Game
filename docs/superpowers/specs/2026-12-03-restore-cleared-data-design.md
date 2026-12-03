# Restore Cleared Data: Design

**Status:** approved by the user (2026-12-03): "Merge back", and only the last clear is backed up.

## Intent
"Clear All Data" permanently deletes every student profile and game record. Admins want a safety net: each clear should save a dated backup, and an admin can later restore it.

## What the admin sees
- A **Restore Data** link next to "Clear All Data ⚠" at the top right of the dashboard. It is gold, so it is not mistaken for the red danger link.
- Clicking it opens a dialog in the existing admin dialog style, showing the **single** backup of the last clear:
  `Last cleared Dec 3, 2026 2:14 PM by admin01 — 4 students, 87 games   [Restore]`
  If that backup was already restored, it shows `Restored Dec 4, 2026 9:02 AM` instead of the button. With no backup yet, it shows `No backup yet — one is saved each time you clear data.`
- Restore asks for confirmation first: "This adds the backed-up students and games back. Anything played since stays." The roster refreshes afterwards.
- The Clear All Data confirmation text changes from "This cannot be undone." to "A backup is saved first; you can restore it from Restore Data." If an earlier backup exists, it adds "This replaces the backup from <date>."

## Behavior
- **Clear** runs one transaction:
  1. Delete the previous backup, if any.
  2. Copy every row of `player_profiles`, `game_analytics` and `gm3_question_history` into the backup tables under a new backup record (time, admin userid, counts).
  3. Truncate as today.

  If any step fails, nothing changes: the old backup stays and no data is cleared. **Only the last clear is ever kept.**
- **Restore (merge back, the user's choice):**
  - Profiles go back unless the username already exists. If it exists, the current profile is kept.
  - Every backed-up game goes back as a new row with its original score, time and date.
  - Question history goes back with duplicates skipped.
  - The whole restore is one transaction.
- **A backup can be restored once.** It is then marked restored with time and admin. A second attempt gets 409 "This backup was already restored". Restoring twice would duplicate every game.
- **Admin-only.** Listing, restoring and clearing all use the existing `require_admin` (401/403).
- At most one backup exists at a time. Each clear replaces it.

## Data
New tables, created by an idempotent migration `migrate_add_data_backups.sql`. Grants go to `game_app`, and `schema.sql` is updated to match.
- `data_backups(id SERIAL PK, cleared_at TIMESTAMPTZ DEFAULT NOW(), cleared_by TEXT, profile_count INT, game_count INT, restored_at TIMESTAMPTZ NULL, restored_by TEXT NULL)`
- `backup_player_profiles`, `backup_game_analytics`, `backup_gm3_question_history`: the same columns as the live tables, plus `backup_id INT REFERENCES data_backups(id)`, with no foreign keys to live tables.

New endpoints: `GET /admin/backup`, which returns the single backup record or `null`, and `POST /admin/backup/restore`. `DELETE /admin/clear-data` keeps its URL and response, with the backup added inside it.

## Non-goals
Keeping more than one backup, partial restores (one section or one student), and backing up questions or the old `scores` table. The clear never touched those.

## Approaches considered
1. **Backup tables in the same database (chosen).** Clear and backup happen in one atomic transaction, restore is plain SQL, and nothing new is needed on the server.
2. A CSV or JSON file dumped to disk on the server. Rejected: it isn't atomic with the clear, the deploy script's `git reset` and redeploys could lose it, and it needs file permissions.
3. Soft delete (mark rows hidden instead of deleting them). Rejected: every existing stats query would need a filter, and it is easy to miss one.
