"""Load the spreadsheet questions into game_questions (once per environment).

Usage: python seed_questions.py [--force]   (uses DATABASE_URL)
Parsing rules are ported from the game scenes (MainScene.readTermColumns,
GM3Level1/2/3) so the table matches what the games read today.
"""
import json
import os
import re
import sys

import openpyxl
from psycopg2.extras import execute_values

from question_banks import BANKS, DEFAULT_POINTS

DEFAULT_XLSX = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "assets", "AccountingElements.xlsx"
)

POINTS_BY_FILL = {"92D050": 100, "FFFF00": 200, "FFC000": 300}
MAX_SCAN_ROWS = 2000

TERM_SHEETS = {
    "normal-balance": "Normal Balance - All",
    "five-elements": "All",
    "normal-balance-2110": "Normal Balance-2110",
    "five-elements-2110": "5 Elements - 2110",
}


def find_sheet(wb, name):
    for n in wb.sheetnames:
        if n.strip().lower() == name.lower():
            return wb[n]
    raise ValueError(f"Sheet '{name}' not found")


def cell_text(cell):
    """Mirror GM3 _getCellText: trimmed display text ('' when blank)."""
    v = cell.value
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


def fill_hex(cell):
    try:
        rgb = cell.fill.fgColor.rgb
    except Exception:
        return ""
    return rgb[-6:].upper() if isinstance(rgb, str) else ""


def read_terms(ws):
    """[(prompt, answer)] in reading order: column by column, like readTermColumns."""
    out = []
    for col in range(1, ws.max_column + 1):
        header = ws.cell(row=1, column=col).value
        if not header:
            continue
        category = str(header).strip()
        for row in range(2, ws.max_row + 1):
            cell = ws.cell(row=row, column=col)
            name = str(cell.value).strip() if cell.value is not None else ""
            if not name:
                continue
            points = POINTS_BY_FILL.get(fill_hex(cell), DEFAULT_POINTS)
            out.append((name, {"category": category, "points": points}))
    return out


def read_equation_easy(ws):
    out = []
    empty = 0
    for r in range(4, MAX_SCAN_ROWS + 1):
        q = cell_text(ws[f"F{r}"])
        raw = cell_text(ws[f"K{r}"])
        if not q and not raw:
            empty += 1
            if empty >= 10:
                break
            continue
        empty = 0
        digits = re.sub(r"[^0-9]", "", raw)
        if q and digits:
            out.append((q, {"value": digits}))
    return out


def normalize_sign(cell):
    t = cell_text(cell).upper()
    if re.search(r"[+＋]", t) or "PLUS" in t or "POSITIVE" in t or t in ("U", "UP") or "INCREASE" in t:
        return "+"
    if (
        re.search(r"[-−‒–—―]", t)
        or "MINUS" in t
        or "NEGATIVE" in t
        or t == "O"
        or "OPPOSITE" in t
        or "DECREASE" in t
    ):
        return "-"
    return "No Effect"


def normalize_code(cell):
    t = cell_text(cell).upper()
    if not t:
        return "NE"
    if t == "O" or "OPPOSITE" in t:
        return "O"
    if t == "NE" or "NO EFFECT" in t or t == "NONE":
        return "NE"
    if t in ("U", "UP", "INCREASE", "INC", "RISE"):
        return "U"
    if re.search(r"[+＋]", t) or "PLUS" in t or "POSITIVE" in t:
        return "U"
    if re.search(r"[-−‒–—―]", t) or "MINUS" in t or "NEGATIVE" in t:
        return "O"
    return "NE"


def read_effects(ws, normalize, blank):
    out = []
    empty = 0
    for r in range(4, MAX_SCAN_ROWS + 1):
        q = cell_text(ws[f"G{r}"])
        vals = [normalize(ws[f"{c}{r}"]) for c in "CDEF"]
        if not q and all(v == blank for v in vals):
            empty += 1
            if empty >= 10:
                break
            continue
        empty = 0
        if not q:
            continue
        out.append((q, dict(zip(("Asset", "Liability", "SE", "NI"), vals))))
    return out


def read_bank(wb, bank):
    if bank in TERM_SHEETS:
        return read_terms(find_sheet(wb, TERM_SHEETS[bank]))
    if bank == "equation-easy":
        return read_equation_easy(find_sheet(wb, "A=L+SE - Easy"))
    if bank == "effects-medium":
        return read_effects(find_sheet(wb, "A=L+SE - Medium"), normalize_sign, "No Effect")
    if bank == "effects-hard":
        return read_effects(find_sheet(wb, "A=L+SE - Hard"), normalize_code, "NE")
    raise ValueError(f"No source for bank {bank}")


def seed(conn, xlsx_path, force=False):
    """Insert spreadsheet questions; returns rows inserted per bank."""
    wb = openpyxl.load_workbook(xlsx_path)
    inserted = {}
    with conn.cursor() as cur:
        for bank in BANKS:
            cur.execute("SELECT 1 FROM game_questions WHERE bank=%s LIMIT 1", (bank,))
            if cur.fetchone():
                if not force:
                    inserted[bank] = 0
                    continue
                cur.execute("DELETE FROM game_questions WHERE bank=%s", (bank,))
            rows = [
                (bank, prompt, json.dumps(answer), i)
                for i, (prompt, answer) in enumerate(read_bank(wb, bank))
            ]
            if rows:
                execute_values(
                    cur,
                    "INSERT INTO game_questions (bank, prompt, answer, sort_order) VALUES %s "
                    "ON CONFLICT (bank, prompt) DO NOTHING",
                    rows,
                )
            cur.execute("SELECT COUNT(*) FROM game_questions WHERE bank=%s", (bank,))
            inserted[bank] = cur.fetchone()[0]
    conn.commit()
    return inserted


if __name__ == "__main__":
    import psycopg2
    from dotenv import load_dotenv

    load_dotenv()
    connection = psycopg2.connect(os.environ["DATABASE_URL"])
    try:
        result = seed(connection, DEFAULT_XLSX, force="--force" in sys.argv)
    finally:
        connection.close()
    for k, v in result.items():
        print(f"{k}: {v}")
