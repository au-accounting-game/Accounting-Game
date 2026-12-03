# AccountingGame
Comp 4710 Senior Design Project - Continuing from previous students

## Question bank

Game questions live in the Postgres table `game_questions`, which backs the admin Answer Sheet page (admins edit questions there). If the API is down or a bank is empty, games fall back to `public/assets/AccountingElements.xlsx`.

**One-time setup** (run as the DB owner/superuser):

```
psql <db> -f src/backend/migrate_add_game_questions.sql
psql <db> -f src/backend/migrate_add_data_backups.sql
```

The second migration enables Clear All Data's backup and Restore Data. Clear All Data uses `DELETE` (not `TRUNCATE`) because the app role lacks the TRUNCATE privilege.

**Seeding** (loads the spreadsheet into the table; skips banks that already have rows):

```
cd src/backend && .venv/bin/python seed_questions.py
```

The seed needs `DATABASE_URL`, taken from the environment or the repo's `.env` (loaded via dotenv). `.venv` is the local dev venv; the server's deploy uses `venv`.

To reseed, add `--force`. Warning: this discards admin edits for that bank. `deploy_script.sh` runs the seed (non-fatally) on each deploy.

Note: if an admin deletes every question in a bank, games fall back to the spreadsheet for that game, and the next deploy's seed refills that bank from the spreadsheet. Keep at least one question in a bank.

**Tests**

- Backend (needs a local Postgres; uses a throwaway `acctgame_test` DB, override with `TEST_PG_ADMIN_URL`):
  `cd src/backend && .venv/bin/python -m pip install -r requirements-dev.txt && .venv/bin/python -m pytest ../../tests/backend`
- Frontend: `npm test`

Dev-only shortcut to the Answer Sheet: `http://localhost:5173/?scene=AdminAnswerSheet`
