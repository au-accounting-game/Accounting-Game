import base64
import json
import os

import itsdangerous
import pytest
from psycopg2.extras import Json

from conftest import BACKEND, _test_url

# SAFETY: must be set before `main` is imported, because main calls load_dotenv()
# (which will not override already-set vars) and the repo .env points at the real DB.
SECRET = "test-secret"
os.environ["DATABASE_URL"] = _test_url()
os.environ["SESSION_SECRET"] = SECRET
os.chdir(BACKEND)  # main.py uses cwd-relative asset paths

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


def _cookie(**data):
    raw = base64.b64encode(json.dumps(data).encode("utf-8"))
    return itsdangerous.TimestampSigner(SECRET).sign(raw).decode("utf-8")


@pytest.fixture
def client(db_url, conn):
    assert main.DATABASE_URL == db_url
    assert "leaderboard" not in main.DATABASE_URL.rsplit("/", 1)[-1]
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def admin(client):
    client.cookies.set("session", _cookie(userid="a1", role="admin"))
    return client


def _insert(conn, bank, prompt, answer, sort_order):
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO public.game_questions (bank, prompt, answer, sort_order) "
            "VALUES (%s,%s,%s,%s)",
            (bank, prompt, Json(answer), sort_order),
        )
    conn.commit()


def _count(conn):
    with conn.cursor() as cur:
        cur.execute("SELECT count(*) FROM public.game_questions")
        return cur.fetchone()[0]


CASH = {"category": "Assets", "points": 100}


def test_banks_lists_all_with_counts(client, conn):
    _insert(conn, "five-elements", "Cash", CASH, 1)
    _insert(conn, "five-elements", "Rent", CASH, 2)
    rows = client.get("/questions/banks").json()
    from question_banks import BANKS
    assert [r["bank"] for r in rows] == list(BANKS)
    fe = next(r for r in rows if r["bank"] == "five-elements")
    assert fe["count"] == 2 and fe["kind"] == "term" and fe["label"] == "5 Elements"
    assert len(fe["categories"]) == 5
    assert next(r for r in rows if r["bank"] == "effects-hard")["count"] == 0


def test_get_bank_ordered(client, conn):
    _insert(conn, "five-elements", "B", CASH, 2)
    _insert(conn, "five-elements", "A", CASH, 1)
    _insert(conn, "normal-balance", "Z", {"category": "Debits", "points": 100}, 0)
    r = client.get("/questions/five-elements")
    assert r.status_code == 200
    assert [q["prompt"] for q in r.json()] == ["A", "B"]
    assert set(r.json()[0]) == {"id", "bank", "prompt", "answer", "sort_order"}


def test_get_unknown_bank_404(client):
    r = client.get("/questions/nope")
    assert r.status_code == 404 and r.json()["detail"] == "Unknown question bank"


def test_write_requires_login(client):
    body = {"prompt": "x", "answer": CASH}
    assert client.post("/admin/questions/five-elements", json=body).status_code == 401
    assert client.put("/admin/questions/1", json=body).status_code == 401
    assert client.delete("/admin/questions/1").status_code == 401


def test_write_requires_admin(client, conn):
    _insert(conn, "five-elements", "Cash", CASH, 1)
    client.cookies.set("session", _cookie(userid="p1", role="professor"))
    body = {"prompt": "x", "answer": CASH}
    r = client.post("/admin/questions/five-elements", json=body)
    assert r.status_code == 403 and r.json()["detail"] == "Admin access required"
    assert client.put("/admin/questions/1", json=body).status_code == 403
    assert client.delete("/admin/questions/1").status_code == 403
    assert _count(conn) == 1
    assert client.get("/questions/five-elements").json()[0]["prompt"] == "Cash"


def test_create_then_get(admin, conn):
    _insert(conn, "five-elements", "Cash", CASH, 5)
    r = admin.post("/admin/questions/five-elements",
                   json={"prompt": "Prepaid Rent", "answer": {"category": "Assets", "points": 200}})
    assert r.status_code == 201
    q = r.json()
    assert q["prompt"] == "Prepaid Rent" and q["sort_order"] == 6 and q["bank"] == "five-elements"
    rows = admin.get("/questions/five-elements").json()
    assert rows[-1] == q


def test_create_duplicate_returns_409(admin):
    body = {"prompt": "Cash", "answer": CASH}
    assert admin.post("/admin/questions/five-elements", json=body).status_code == 201
    r = admin.post("/admin/questions/five-elements", json=body)
    assert r.status_code == 409
    assert r.json()["detail"] == "Question already exists in this bank"


def test_create_keeps_text_verbatim(admin):
    text = "Stockholder's <b>Equity</b> $1,200"
    r = admin.post("/admin/questions/five-elements", json={"prompt": text, "answer": CASH})
    assert r.status_code == 201
    assert admin.get("/questions/five-elements").json()[0]["prompt"] == text


def test_create_rejects_blank_prompt(admin, conn):
    r = admin.post("/admin/questions/five-elements", json={"prompt": "   ", "answer": CASH})
    assert r.status_code == 422 and r.json()["detail"] == "Question text is required"
    assert _count(conn) == 0


def test_create_rejects_bad_answer(admin, conn):
    ans = {"Asset": "+", "Liability": "U", "SE": "O", "NI": "NE"}
    r = admin.post("/admin/questions/effects-hard", json={"prompt": "q", "answer": ans})
    assert r.status_code == 422
    assert _count(conn) == 0


def test_update_changes_answer(admin):
    q = admin.post("/admin/questions/five-elements", json={"prompt": "Cash", "answer": CASH}).json()
    new = {"category": "Revenues/Gains", "points": 300}
    r = admin.put(f"/admin/questions/{q['id']}", json={"prompt": " Cash2 ", "answer": new})
    assert r.status_code == 200
    assert r.json()["answer"] == new and r.json()["prompt"] == "Cash2"
    assert admin.get("/questions/five-elements").json()[0]["answer"] == new


def test_update_missing_404(admin):
    r = admin.put("/admin/questions/99999", json={"prompt": "x", "answer": CASH})
    assert r.status_code == 404 and r.json()["detail"] == "Question not found"


def test_delete_removes(admin, conn):
    q = admin.post("/admin/questions/five-elements", json={"prompt": "Cash", "answer": CASH}).json()
    r = admin.delete(f"/admin/questions/{q['id']}")
    assert r.status_code == 200 and r.json() == {"status": "success"}
    assert _count(conn) == 0
    assert admin.delete(f"/admin/questions/{q['id']}").status_code == 404


def test_clear_data_still_admin_only(client):
    assert client.delete("/admin/clear-data").status_code == 401
    client.cookies.set("session", _cookie(userid="s1", role="student"))
    r = client.delete("/admin/clear-data")
    assert r.status_code == 403 and r.json()["detail"] == "Admin access required"
