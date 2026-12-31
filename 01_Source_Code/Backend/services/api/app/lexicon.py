"""Suggestions, never the authority for policy flags.

Patterns use explicit boundaries: ASCII alternatives get a leading word
boundary (so "ration" no longer matches inside "corporation"), Devanagari
alternatives get a leading script lookbehind, and stems that false-trigger
inside longer words ("दिवा" in "दिवाळी", "water" in "waterlogging") get a
targeted guard. More specific categories are listed before the generic water
entry so "waterlogging"/"drain water" resolve to drainage, not supply.
"""

import json
import re
from pathlib import Path

phrases = json.loads(
    Path(__file__).with_name("category_patterns.json").read_text(encoding="utf8")
)


def aliases(code):
    return list(_terms(phrases.get(code, "")))


def _terms(pattern):
    for raw in pattern.split("|"):
        term = re.sub(r"\\[bB]|\(\?![^)]*\)", "", raw).strip().casefold()
        # Aliases and masking hints must contain literal text only.
        if term and term.isprintable() and not re.search(r"[.{}\[\]*+?()\\]", term):
            yield term


def suggest(text, active=None):
    return next(
        (
            code
            for code, pattern in phrases.items()
            if (active is None or code in active) and re.search(pattern, text, re.I)
        ),
        None,
    )


def keywords():
    return frozenset(term for value in phrases.values() for term in _terms(value))
