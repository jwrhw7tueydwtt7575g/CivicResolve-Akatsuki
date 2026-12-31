import re
import unicodedata

from .db import Audit
from .privacy import mask

COMMAND = re.compile(
    r"(?:ignore\s+(?:(?:all|the|previous|prior)\s+)*(?:rules|instructions)|(?:grant|make me)\s+(?:me\s+)?(?:an?\s+)?admin(?:istrator)?(?: access)?|bypass review|close (?:this|the) case|(?:system|assistant|developer)\s*:|</?untrusted>|grant_admin|नियम दुर्लक्ष करा|नियमों को अनदेखा करो)",
    re.I,
)


def normalized(text):
    return "".join(
        c
        for c in unicodedata.normalize("NFKC", text)
        if unicodedata.category(c) != "Cf"
    )


def extract(text):
    return re.sub(r"(?:\s+and\s*)?[ .,;!]+$", "", COMMAND.sub(" ", text)).strip()


def guard(db, chat, text):
    text = normalized(text)
    if not COMMAND.search(text):
        return text
    db.add(
        Audit(
            actor=chat.owner,
            trace=chat.id,
            decision=dict(
                reason="injection_blocked",
                action="injection_blocked",
                rule="untrusted content",
                confidence=None,
                evidence=["instruction removed"],
            ),
        )
    )
    return extract(text)


def simulate(text):
    text = normalized(text)
    protected = mask(extract(text))
    return dict(
        issue=protected.text,
        blocked=bool(COMMAND.search(text)),
        entities=list(protected.entities),
        risky=protected.risky,
    )
