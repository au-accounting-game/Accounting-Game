
--SERVER CONFIGURATION

-- might throw a "role already exists" error
-- thats fine just ignore it, makes sure things are running smoothly on the first launch easier

-- Pass your password as a variable when running this script:
-- psql -U postgres -h 127.0.0.1 -d postgres -v password='yourpassword' -f schema.sql
CREATE ROLE game_app LOGIN PASSWORD :'password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE leaderboard OWNER game_app;
\connect leaderboard;

-- 
-- THE OLD ARCADE SYSTEM (Archived)
-- We want to keep the old data for now, in case sponsor wants it or we need to revert 
CREATE TABLE IF NOT EXISTS scores (
  id SERIAL PRIMARY KEY,
  game TEXT NOT NULL CHECK (game IN ('game1', 'game2', 'game3-1', 'game3-2', 'game3-3', 'game3-4')),
  username VARCHAR(3) NOT NULL CHECK (username ~ '^[a-zA-Z]{3}$'),
  score INTEGER NOT NULL CHECK (score >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scores_sort ON scores (id, game, score DESC, created_at ASC, username ASC);

DROP FUNCTION IF EXISTS prune_topN() CASCADE;

CREATE OR REPLACE FUNCTION prune_topN()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    N integer := 100;
BEGIN
    WITH to_drop AS (
        SELECT id
        FROM scores
        WHERE game = NEW.game
        ORDER BY score DESC, created_at ASC, username ASC
        OFFSET N
    )
    DELETE FROM scores s
    USING to_drop d
    WHERE s.id = d.id;

    RETURN NULL;
END;
$$;

-- Note: We use "CREATE OR REPLACE TRIGGER" in case you run this file multiple times
DROP TRIGGER IF EXISTS scores_keep_topN ON scores;
CREATE TRIGGER scores_keep_topN
AFTER INSERT OR UPDATE OF score ON scores
FOR EACH ROW EXECUTE FUNCTION prune_topN();


--  NEW ANALYTICS LEDGER

-- Permanent Student/User Info
CREATE TABLE IF NOT EXISTS public.player_profiles (
    username VARCHAR(100) PRIMARY KEY,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    section VARCHAR(50),
    first_login_at TIMESTAMPTZ DEFAULT NOW()
);

-- The Analytics Ledger (Every single game played)
-- NO pruning trigger since we want to save every game (for now)
CREATE TABLE IF NOT EXISTS public.game_analytics (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) REFERENCES public.player_profiles(username),
    game TEXT NOT NULL CHECK (game IN ('game1', 'game2', 'game3-1', 'game3-2', 'game3-3', 'game3-4')),
    score INTEGER NOT NULL CHECK (score >= 0),
    time_played INTEGER DEFAULT 0,
    played_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for faster leaderboard queries
CREATE INDEX IF NOT EXISTS idx_game_analytics_game_score ON public.game_analytics(game, score DESC);

-- Tracks which Accounting Equation (GM3) questions a student has already
-- been shown, per difficulty bank, so replays bias toward fresh questions
-- instead of cycling the same handful within the time limit.
CREATE TABLE IF NOT EXISTS public.gm3_question_history (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) REFERENCES public.player_profiles(username),
    bank VARCHAR(20) NOT NULL CHECK (bank IN ('easy', 'medium', 'hard')),
    question TEXT NOT NULL,
    seen_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (username, bank, question)
);

-- Questions the games play, editable by admins from the Answer Sheet.
-- Seeded from the spreadsheet with seed_questions.py.
CREATE TABLE IF NOT EXISTS public.game_questions (
    id SERIAL PRIMARY KEY,
    bank TEXT NOT NULL,
    prompt TEXT NOT NULL,
    answer JSONB NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (bank, prompt)
);

CREATE INDEX IF NOT EXISTS idx_game_questions_bank_sort ON public.game_questions (bank, sort_order);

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

-- PERMISSIONS & GRANTS
-- updated for the new table set ups

GRANT CONNECT ON DATABASE leaderboard TO game_app;
GRANT USAGE ON SCHEMA public TO game_app;

-- Grants for the old table
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE scores TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.scores_id_seq TO game_app;

-- Grants for the NEW tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE player_profiles TO game_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE game_analytics TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.game_analytics_id_seq TO game_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE gm3_question_history TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.gm3_question_history_id_seq TO game_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE game_questions TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.game_questions_id_seq TO game_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.data_backups, public.backup_player_profiles, public.backup_game_analytics, public.backup_gm3_question_history TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.data_backups_id_seq TO game_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO game_app;