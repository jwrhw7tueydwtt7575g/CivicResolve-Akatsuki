"""Nanded district pin geometry shared with the client map helpers.

Town centres come from GeoNames (CC BY 4.0); coordinates are stored as the
same lat/lon pairs the offline map uses. Public responses never return exact
pins: they snap coordinates to a coarse grid and apply k-anonymity.
"""

import json
import re
from functools import cache
from math import cos, floor, radians
from pathlib import Path

# lat_min, lon_min, lat_max, lon_max (Nanded district bounding box, aligned to
# nanded-outlines.json and the SVG [0, 1000] projection).
DISTRICT_BBOX = (18.25, 76.90, 19.95, 78.40)
PIN_GRID = 0.01  # ~1.1 km latitude; coarser than any single civic site street.

TOWNS: dict[str, tuple[float, float]] = {
    "Kinwat": (19.62557, 78.1987),
    "Mahur": (19.84902, 77.92416),
    "Bhokar": (19.21933, 77.66962),
    "Umri": (19.0391, 77.64539),
    "Himayatnagar": (19.42495, 77.87605),
    "Ardhapur": (19.28245, 77.37245),
    "Mudkhed": (19.15657, 77.50304),
    "Dharmabad": (18.89116, 77.8494),
    "Hadgaon": (19.49552, 77.65863),
    "Nanded": (19.16023, 77.31497),
    "Biloli": (18.77385, 77.72463),
    "Degloor": (18.54829, 77.57695),
    "Naigaon": (18.84825, 77.531),
    "Kandhar": (18.87312, 77.19231),
    "Loha": (18.94484, 77.11553),
    "Mukhed": (18.70636, 77.36795),
}

# Display aliases for the 16 talukas; the canonical zone comes from the pack.
ZONE_ALIASES: dict[str, tuple[str, ...]] = {
    "Nanded": ("नांदेड", "नांडेड"),
    "Ardhapur": ("अर्धापूर", "अर्धापुर"),
    "Mudkhed": ("मुदखेड",),
    "Bhokar": ("भोकर",),
    "Biloli": ("बिलोली",),
    "Degloor": ("देगलूर", "देगळूर"),
    "Kandhar": ("कंधार",),
    "Loha": ("लोहा",),
    "Naigaon": ("नायगाव", "नायगांव"),
    "Hadgaon": ("हदगाव", "हदगांव"),
    "Kinwat": ("किनवट",),
    "Mahur": ("महूर",),
    "Dharmabad": ("धर्माबाद",),
    "Umri": ("उमरी",),
    "Himayatnagar": ("हिमायतनगर",),
    "Mukhed": ("मुखेड",),
}

# Small towns that only exist in fixtures (Central/North) resolve to Nanded.
FIXTURE_ZONES = ("Central", "North")


def valid_pin(lat: float | None, lon: float | None) -> bool:
    if lat is None or lon is None:
        return False
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return False
    lat_min, lon_min, lat_max, lon_max = DISTRICT_BBOX
    return lat_min <= lat <= lat_max and lon_min <= lon <= lon_max


@cache
def _outlines():
    # Same simplified geoBoundaries ADM3 paths as packages/design (see docs/map.md).
    # Split on M/m so multi-subpath zones (like Nanded's exclave) stay separate rings.
    source = (
        Path(__file__).resolve().parents[4] / "Database/fixtures/nanded-outlines.json"
    )
    result = {}
    for name, path in json.loads(source.read_text()).items():
        rings = []
        for part in re.split(r"[Mm]", path):
            pts = [
                (float(x), float(y))
                for x, y in re.findall(r"(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", part)
            ]
            if len(pts) >= 3:
                rings.append(pts)
        result[name] = rings
    return result


def _contains(points, x, y):
    inside = False
    x0, y0 = points[-1]
    for x1, y1 in points:
        if (y1 > y) != (y0 > y) and x < (x0 - x1) * (y - y1) / (y0 - y1) + x1:
            inside = not inside
        x0, y0 = x1, y1
    return inside


def nearest_zone(lat: float, lon: float, zones: set[str] | frozenset[str]):
    """Use map polygons first and the nearest town for gaps inside the box.

    Fixture packs use Central/North: a valid pin maps to whichever fixture zone
    is present (the pack only has one/two synthetic zones).
    """
    if not valid_pin(lat, lon):
        return None
    known = [(z, p) for z, p in TOWNS.items() if z in zones]
    if not known:
        fixture = [z for z in zones if z in FIXTURE_ZONES]
        if fixture:
            return "Central" if "Central" in fixture else fixture[0]
        return None
    x, y = (lon - 76.8) * 1000 / 1.85, (19.99 - lat) * 1000 / 1.74
    for zone, rings in _outlines().items():
        if any(_contains(ring, x, y) for ring in rings):
            return zone if zone in zones else None
    kx = cos(radians(lat))
    best = min(
        known,
        key=lambda item: (item[1][0] - lat) ** 2 + ((item[1][1] - lon) * kx) ** 2,
    )
    return best[0]


def snap_pin(lat: float, lon: float) -> tuple[float, float]:
    """Coarse grid centre used in place of an exact pin in public views."""
    return (
        round(floor(lat / PIN_GRID + 0.5) * PIN_GRID, 4),
        round(floor(lon / PIN_GRID + 0.5) * PIN_GRID, 4),
    )


def protect_terms(zones) -> frozenset[str]:
    """Zone names/aliases and civic keywords that must survive PII masking."""
    from .lexicon import keywords

    terms = {piece.casefold() for key in keywords() for piece in (key, *key.split())}
    for zone in zones or ():
        terms.add(str(zone).casefold())
        for alias in ZONE_ALIASES.get(zone, ()):
            terms.add(alias.casefold())
    return frozenset(terms)


def zones_in_text(text: str, zones) -> set[str]:
    """All canonical zones mentioned in text.

    English names match whole words. Localized aliases accept inflected forms
    such as "नांदेडमध्ये" still resolve to Nanded. The short fixture markers
    "उत्तर"/"मध्य" use script boundaries so "मध्ये" never implies Central.
    """
    folded = (text or "").casefold()
    found = set()
    for zone in zones:
        if re.search(r"(?<!\w)" + re.escape(str(zone).casefold()) + r"(?!\w)", folded):
            found.add(zone)
        if any(alias in (text or "") for alias in ZONE_ALIASES.get(zone, ())):
            found.add(zone)
    if "North" in zones and re.search(
        r"(?<![\u0900-\u097f])उत्तर(?![\u0900-\u097f])", text or ""
    ):
        found.add("North")
    if "Central" in zones and re.search(
        r"(?<![\u0900-\u097f])मध्य(?![\u0900-\u097f])", text or ""
    ):
        found.add("Central")
    return found


def detect_zone(text: str, zones) -> str | None:
    """Find a canonical zone mentioned by name or localized alias."""
    found = zones_in_text(text, zones)
    if not found:
        return None
    for zone in sorted(found):
        return zone
    return None


def distance_m(lat, lon, other_lat, other_lon):
    from math import asin, sin, sqrt

    a = (
        sin(radians(other_lat - lat) / 2) ** 2
        + cos(radians(lat))
        * cos(radians(other_lat))
        * sin(radians(other_lon - lon) / 2) ** 2
    )
    return 12742000 * asin(sqrt(min(1, a)))
