import os
import re
import sys
from pathlib import Path

import psycopg2
import pytest

BACKEND = Path(__file__).resolve().parents[2] / "src" / "backend"
sys.path.insert(0, str(BACKEND))

ADMIN_URL = os.environ.get("TEST_PG_ADMIN_URL", "postgresql://127.0.0.1:5432/postgres")
TEST_DB = "acctgame_test"
SKIP_LINE = re.compile(r"^\s*(CREATE\s+ROLE|CREATE\s+DATABASE|\\connect)", re.I)
# Statements that need the prod role or touch privileges; irrelevant in tests
SKIP_STMT = re.compile(r"(GRANT\s[^;]*;|ALTER\s+DEFAULT\s+PRIVILEGES[^;]*;)", re.I)


def _sql_text(path):
    lines = [l for l in path.read_text().splitlines() if not SKIP_LINE.match(l)]
    return SKIP_STMT.sub("", "\n".join(lines))


def _test_url():
    from urllib.parse import urlsplit, urlunsplit
    parts = urlsplit(ADMIN_URL)
    return urlunsplit(parts._replace(path="/" + TEST_DB))


@pytest.fixture(scope="session")
def db_url():
    admin = psycopg2.connect(ADMIN_URL)
    admin.autocommit = True
    cur = admin.cursor()
    cur.execute(f"DROP DATABASE IF EXISTS {TEST_DB}")
    cur.execute(f"CREATE DATABASE {TEST_DB}")
    url = _test_url()
    c = psycopg2.connect(url)
    c.autocommit = True
    cc = c.cursor()
    cc.execute(_sql_text(BACKEND / "schema.sql"))
    for mig in sorted(BACKEND.glob("migrate_*.sql")):
        cc.execute(_sql_text(mig))
    c.close()
    yield url
    cur.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
    admin.close()


@pytest.fixture
def conn(db_url):
    c = psycopg2.connect(db_url)
    cur = c.cursor()
    cur.execute(
        "SELECT tablename FROM pg_tables WHERE schemaname='public'"
    )
    tables = [r[0] for r in cur.fetchall()]
    if tables:
        cur.execute(
            "TRUNCATE " + ", ".join(f"public.{t}" for t in tables) + " RESTART IDENTITY CASCADE"
        )
    c.commit()
    yield c
    c.rollback()
    c.close()
