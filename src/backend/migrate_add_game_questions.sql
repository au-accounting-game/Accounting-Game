-- Questions for the games, editable by admins (Answer Sheet).
-- Safe to re-run. Populate with: python seed_questions.py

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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.game_questions TO game_app;
GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.game_questions_id_seq TO game_app;
