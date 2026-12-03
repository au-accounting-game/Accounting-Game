from pathlib import Path

import openpyxl
import pytest

from question_banks import BANKS, validate_answer
from seed_questions import seed

XLSX = str(Path(__file__).resolve().parents[2] / "public" / "assets" / "AccountingElements.xlsx")


def rows_for(conn, bank):
    cur = conn.cursor()
    cur.execute("SELECT prompt, answer FROM game_questions WHERE bank=%s ORDER BY sort_order", (bank,))
    return cur.fetchall()


def test_seed_counts_match_spreadsheet(conn):
    seed(conn, XLSX)
    for bank in BANKS:
        assert len(rows_for(conn, bank)) > 0, bank
    ws = openpyxl.load_workbook(XLSX)["Normal Balance - All"]
    names = set()
    for col in ws.iter_cols(min_row=2):
        for c in col:
            if c.value is not None and str(c.value).strip():
                names.add((col[0].column, str(c.value).strip()))
    # duplicates collapse on (bank, prompt)
    assert len(rows_for(conn, "normal-balance")) == len({n for _, n in names})


def test_seed_term_points_from_color(conn):
    seed(conn, XLSX)
    rows = dict(rows_for(conn, "five-elements"))
    assert rows["Accounts Receivable"] == {"category": "Assets", "points": 100}
    assert rows["Accumulated Depletion"]["points"] == 200


def test_seed_equation_easy(conn):
    seed(conn, XLSX)
    rows = [a for p, a in rows_for(conn, "equation-easy") if p.startswith("Tigers Unlimited has a $1,000 mortgage")]
    assert rows == [{"value": "1500"}]


def test_seed_effects_codes(conn):
    seed(conn, XLSX)
    keys = {"Asset", "Liability", "SE", "NI"}
    for p, a in rows_for(conn, "effects-hard"):
        assert set(a) == keys and set(a.values()) <= {"U", "O", "NE"}
    for p, a in rows_for(conn, "effects-medium"):
        assert set(a) == keys and set(a.values()) <= {"+", "-", "No Effect"}


def test_seed_skips_existing_bank(conn):
    first = seed(conn, XLSX)
    second = seed(conn, XLSX)
    assert all(v == 0 for v in second.values()) and set(second) == set(BANKS)
    assert seed(conn, XLSX, force=True) == first


def test_validate_answer_rejects():
    with pytest.raises(ValueError):
        validate_answer("five-elements", {"category": "Cash", "points": 100})
    with pytest.raises(ValueError):
        validate_answer("effects-hard", {"Asset": "+", "Liability": "U", "SE": "O", "NI": "NE"})
    assert validate_answer("normal-balance", {"category": "Debits"}) == {"category": "Debits", "points": 100}
