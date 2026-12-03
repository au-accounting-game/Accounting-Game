"""The fixed list of question banks the games play, plus answer validation."""

DEBIT_CREDIT = ["Debits", "Credits"]
FIVE_ELEMENTS = [
    "Assets",
    "Liabilities",
    "Stockholders Equity",
    "Expenses/Losses",
    "Revenues/Gains",
]
POINT_VALUES = (100, 200, 300)
DEFAULT_POINTS = 100
EFFECT_KEYS = ("Asset", "Liability", "SE", "NI")
SIGNS = ("+", "-", "No Effect")
CODES = ("U", "O", "NE")

# Key order is the admin display order.
BANKS = {
    "normal-balance": {
        "label": "Normal Balance (Debit/Credit)",
        "kind": "term",
        "categories": DEBIT_CREDIT,
    },
    "five-elements": {
        "label": "5 Elements",
        "kind": "term",
        "categories": FIVE_ELEMENTS,
    },
    "normal-balance-2110": {
        "label": "Normal Balance – ACCT 2110",
        "kind": "term",
        "categories": DEBIT_CREDIT,
    },
    "five-elements-2110": {
        "label": "5 Elements – ACCT 2110",
        "kind": "term",
        "categories": FIVE_ELEMENTS,
    },
    "equation-easy": {
        "label": "Accounting Equation – Easy",
        "kind": "number",
        "categories": [],
    },
    "effects-medium": {
        "label": "Effect of Transactions – Medium",
        "kind": "sign",
        "categories": [],
    },
    "effects-hard": {
        "label": "Accounting Errors",
        "kind": "code",
        "categories": [],
    },
}


def validate_answer(bank, answer):
    """Return the normalized answer for `bank`, or raise ValueError(reason)."""
    if bank not in BANKS:
        raise ValueError(f"Unknown bank: {bank}")
    if not isinstance(answer, dict):
        raise ValueError("Answer must be an object")
    spec = BANKS[bank]
    kind = spec["kind"]

    if kind == "term":
        category = answer.get("category")
        if category not in spec["categories"]:
            raise ValueError("Category must be one of: " + ", ".join(spec["categories"]))
        points = answer.get("points", DEFAULT_POINTS)
        if points is None:
            points = DEFAULT_POINTS
        if isinstance(points, bool) or points not in POINT_VALUES:
            raise ValueError("Points must be one of: 100, 200, 300")
        return {"category": category, "points": int(points)}

    if kind == "number":
        value = answer.get("value")
        if not isinstance(value, str) or not value.isascii() or not value.isdigit():
            raise ValueError("Answer must be a whole number (digits only)")
        return {"value": value}

    allowed = SIGNS if kind == "sign" else CODES
    if set(answer) != set(EFFECT_KEYS):
        raise ValueError("Answer must have exactly: " + ", ".join(EFFECT_KEYS))
    for key in EFFECT_KEYS:
        if answer[key] not in allowed:
            raise ValueError(f"{key} must be one of: " + ", ".join(allowed))
    return {key: answer[key] for key in EFFECT_KEYS}
