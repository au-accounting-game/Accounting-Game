-- Adds backup tables for Clear All Data / Restore Data. Safe to re-run.

-- Backup of the last "Clear All Data" (at most one row in data_backups).
-- Backup tables mirror the live ones plus backup_id; no unique constraints
-- or foreign keys to live tables, so they can hold any snapshot.
CREATE TABLE IF NOT EXISTS public.data_backups (
    id SERIAL PRIMARY KEY,
    cleared_at TIMESTAMPTZ DEFAULT NOW(),
    cleared_by TEXT,
    profile_count INT NOT NULL,
    game_count INT NOT NULL,
    restored_at TIMESTAMPTZ,
    restored_by TEXT
);

CREATE TABLE IF NOT EXISTS public.backup_player_profiles (
    backup_id INT NOT NULL REFERENCES public.data_backups(id) ON DELETE CASCADE,
    username VARCHAR(100),
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    section VARCHAR(50),
    first_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.backup_game_analytics (
    backup_id INT NOT NULL REFERENCES public.data_backups(id) ON DELETE CASCADE,
    username VARCHAR(100),
    game TEXT,
    score INTEGER,
    time_played INTEGER,
    played_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.backup_gm3_question_history (
    backup_id INT NOT NULL REFERENCES public.data_backups(id) ON DELETE CASCADE,
    username VARCHAR(100),
    bank VARCHAR(20),
    question TEXT,
    seen_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_backup_profiles_bid ON public.backup_player_profiles(backup_id);
CREATE INDEX IF NOT EXISTS idx_backup_games_bid ON public.backup_game_analytics(backup_id);
CREATE INDEX IF NOT EXISTS idx_backup_gm3_bid ON public.backup_gm3_question_history(backup_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.data_backups, public.backup_player_profiles, public.backup_game_analytics, public.backup_gm3_question_history TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.data_backups_id_seq TO game_app;
