"""Distinguish report starters and field-only replies from actual complaints."""

import re

from .geo import ZONE_ALIASES, detect_zone

_STARTER = re.compile(
    r"(?:(?:hi|hello|hey)[, ]+)?(?:please )?"
    r"(?:(?:i |we )?(?:want to |need to |would like to |wanna |have |have to |am |can i )?"
    r"(?:report(?:ing)?|file|register|submit|new|log|raise|make|lodge|complain)(?: about)? ?"
    r"|there(?: is|’s|'s)|i have|we have)?\s*(?:(?:a|an|one|some|my) )?"
    r"(?:problem|issue|complaint|grievance|report)?"
    r"|(?:(?:see|look at|check|report|in|please check) )?(?:(?:this|the|my|attached) )?(?:photo|image|picture|pic)"
    r"|(?:मला |मुझे )?(?:एक )?(?:तक्रार|शिकायत|समस्या|दिक्कत|प्रश्न)(?: नोंदवायची| करायची| द्यायची| दर्ज करनी| दर्ज| करनी)?(?: आहे| है)?"
    r"|(?:नवीन तक्रार|नई शिकायत|takrar karaychi|shikayat darj|(?:या|हा|यह|इस|ये) फ़?ोटो(?: में|मध्ये)?)",
    re.I,
)


def needs_issue(text, zones=()):
    value = " ".join((text or "").strip(" !?.।,").split())
    zone = detect_zone(value, zones)
    if zone:
        for alias in (zone, *ZONE_ALIASES.get(zone, ())):
            value = re.sub(
                r"(?<!\w)(?:(?:at|in|near) )?"
                + re.escape(alias)
                + r"(?:\s*मध्ये| में)?(?!\w)",
                "",
                value,
                flags=re.I,
            ).strip(" ,.-")
    return not value or bool(_STARTER.fullmatch(value))
