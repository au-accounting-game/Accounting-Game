import base64
import json
import os

import itsdangerous
import pytest

from conftest import BACKEND, _test_url

# SAFETY: must be set before `main` is imported (see test_questions_api.py).
SECRET = "test-secret"
os.environ["DATABASE_URL"] = _test_url()
os.environ["SESSION_SECRET"] = SECRET
os.chdir(BACKEND)

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


def _cookie(**data):
    raw = base64.b64encode(json.dumps(data).encode("utf-8"))
    return itsdangerous.TimestampSigner(SECRET).sign(raw).decode("utf-8")


APP_ROLE = "acctgame_test_app"  # cluster-wide role; created if missing, dropped at session end
_LIVE = ["player_profiles", "game_analytics", "gm3_question_history"]
_BACKUP = ["data_backups", "backup_player_profiles", "backup_game_analytics",
           "backup_gm3_question_history"]


@pytest.fixture(scope="session")
def app_role(db_url):
    """A role with exactly the grants the migrations give game_app (no TRUNCATE)."""
    import psycopg2
    c = psycopg2.connect(db_url)
    c.autocommit = True
    cur = c.cursor()
    cur.execute(f"""DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
            CREATE ROLE {APP_ROLE} NOLOGIN;
        END IF; END $$;""")
    cur.execute(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")
    for t in _LIVE + _BACKUP:
        cur.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.{t} TO {APP_ROLE}")
    for seq in ["game_analytics_id_seq", "gm3_question_history_id_seq", "data_backups_id_seq"]:
        cur.execute(f"GRANT USAGE, SELECT, UPDATE ON SEQUENCE public.{seq} TO {APP_ROLE}")
    c.close()
    yield APP_ROLE
    # db_url teardown drops the DB afterwards; drop privileges first, then the role.
    c = psycopg2.connect(db_url)
    c.autocommit = True
    cur = c.cursor()
    cur.execute(f"DROP OWNED BY {APP_ROLE}")
    cur.execute(f"DROP ROLE IF EXISTS {APP_ROLE}")
    c.close()


@pytest.fixture
def client(db_url, conn, app_role, monkeypatch):
    assert main.DATABASE_URL == db_url
    assert "leaderboard" not in main.DATABASE_URL.rsplit("/", 1)[-1]
    # The app's pool runs as the unprivileged role, like game_app in production.
    monkeypatch.setattr(main, "DATABASE_URL", f"{db_url}?options=-c%20role%3D{app_role}")
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def admin(client):
    client.cookies.set("session", _cookie(userid="a1", role="admin"))
    return client


def _q(conn, sql, args=None):
    with conn.cursor() as cur:
        cur.execute(sql, args)
        rows = cur.fetchall() if cur.description else None
    conn.commit()
    return rows


def _profile(conn, username, first="F"):
    _q(conn, "INSERT INTO public.player_profiles (username, first_name, last_name, section) "
             "VALUES (%s,%s,'L','S1')", (username, first))


def _game(conn, username, game="game1", score=10, played="2026-01-02T03:04:05+00"):
    _q(conn, "INSERT INTO public.game_analytics (username, game, score, time_played, played_at) "
             "VALUES (%s,%s,%s,5,%s)", (username, game, score, played))


def _seed(conn):
    _profile(conn, "u1", "Ann")
    _profile(conn, "u2", "Bob")
    _game(conn, "u1", score=1)
    _game(conn, "u1", score=2)
    _game(conn, "u2", score=3)
    _q(conn, "INSERT INTO public.gm3_question_history (username, bank, question) "
             "VALUES ('u1','easy','q1')")


def _n(conn, table):
    return _q(conn, f"SELECT count(*) FROM public.{table}")[0][0]


def test_clear_creates_backup(admin, conn):
    _seed(conn)
    assert admin.delete("/admin/clear-data").json() == {
        "status": "success", "message": "All data cleared"}
    assert _n(conn, "player_profiles") == _n(conn, "game_analytics") == 0
    assert _n(conn, "gm3_question_history") == 0
    b = admin.get("/admin/backup").json()["backup"]
    assert (b["profile_count"], b["game_count"]) == (2, 3)
    assert b["cleared_by"] == "a1" and b["cleared_at"]
    assert b["restored_at"] is None and b["restored_by"] is None
    assert _n(conn, "backup_gm3_question_history") == 1


def test_no_backup_returns_null(admin):
    assert admin.get("/admin/backup").json() == {"backup": None}


def test_second_clear_replaces_backup(admin, conn):
    _seed(conn)
    admin.delete("/admin/clear-data")
    _profile(conn, "u9")
    _game(conn, "u9", score=9)
    admin.delete("/admin/clear-data")
    assert _n(conn, "data_backups") == 1
    assert _q(conn, "SELECT username FROM public.backup_player_profiles") == [("u9",)]
    assert _n(conn, "backup_game_analytics") == 1
    assert _n(conn, "backup_gm3_question_history") == 0


def test_clear_empty_keeps_existing_backup(admin, conn):
    _seed(conn)
    assert admin.delete("/admin/clear-data").status_code == 200
    before = admin.get("/admin/backup").json()["backup"]
    r = admin.delete("/admin/clear-data")
    assert r.status_code == 200
    assert r.json() == {"status": "success", "message": "Nothing to clear"}
    assert admin.get("/admin/backup").json()["backup"] == before


def test_clear_empty_without_backup_stays_null(admin):
    assert admin.delete("/admin/clear-data").status_code == 200
    assert admin.get("/admin/backup").json() == {"backup": None}


def test_restore_merges_with_new_data(admin, conn):
    _seed(conn)
    admin.delete("/admin/clear-data")
    _profile(conn, "newkid", "New")
    _game(conn, "newkid", score=77)
    _profile(conn, "u1", "Current")
    r = admin.post("/admin/backup/restore")
    assert r.status_code == 200
    assert r.json() == {"status": "success", "restored_profiles": 1, "restored_games": 3}
    users = dict(_q(conn, "SELECT username, first_name FROM public.player_profiles"))
    assert users == {"u1": "Current", "u2": "Bob", "newkid": "New"}
    assert _n(conn, "game_analytics") == 4
    assert _q(conn, "SELECT score FROM public.game_analytics WHERE username='newkid'") == [(77,)]
    played = _q(conn, "SELECT DISTINCT to_char(played_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') FROM public.game_analytics "
                      "WHERE username IN ('u1','u2')")
    assert len(played) == 1
    assert played[0][0] == "2026-01-02 03:04:05"
    assert _n(conn, "gm3_question_history") == 1
    b = admin.get("/admin/backup").json()["backup"]
    assert b["restored_at"] and b["restored_by"] == "a1"


def test_restore_twice_409(admin, conn):
    _seed(conn)
    admin.delete("/admin/clear-data")
    assert admin.post("/admin/backup/restore").status_code == 200
    r = admin.post("/admin/backup/restore")
    assert r.status_code == 409
    assert r.json()["detail"] == "This backup was already restored"
    assert _n(conn, "game_analytics") == 3


def test_restore_without_backup_404(admin):
    r = admin.post("/admin/backup/restore")
    assert r.status_code == 404
    assert r.json()["detail"] == "No backup to restore"


def test_backup_endpoints_admin_only(client, conn):
    _seed(conn)
    calls = [("get", "/admin/backup"), ("post", "/admin/backup/restore"),
             ("delete", "/admin/clear-data")]
    for who, code in ((None, 401), ("student", 403)):
        client.cookies.clear()
        if who:
            client.cookies.set("session", _cookie(userid="s1", role="student"))
        for method, url in calls:
            assert getattr(client, method)(url).status_code == code, (who, url)
    assert _n(conn, "player_profiles") == 2
    assert _n(conn, "game_analytics") == 3
    assert _n(conn, "data_backups") == 0


def test_clear_failure_keeps_old_backup_and_data(admin, conn):
    _seed(conn)
    admin.delete("/admin/clear-data")
    old = _q(conn, "SELECT id, cleared_at, profile_count FROM public.data_backups")
    _profile(conn, "fresh")
    _game(conn, "fresh", score=5)
    _q(conn, """
        CREATE FUNCTION public.boom() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'boom'; END $$;
        CREATE TRIGGER boom_trg BEFORE DELETE ON public.player_profiles
        FOR EACH STATEMENT EXECUTE FUNCTION public.boom();
    """)
    try:
        r = admin.delete("/admin/clear-data")
    finally:
        _q(conn, "DROP TRIGGER boom_trg ON public.player_profiles; DROP FUNCTION public.boom();")
    assert r.status_code == 500
    assert _n(conn, "player_profiles") == 1
    assert _n(conn, "game_analytics") == 1
    assert _q(conn, "SELECT id, cleared_at, profile_count FROM public.data_backups") == old
    assert _n(conn, "backup_player_profiles") == 2
