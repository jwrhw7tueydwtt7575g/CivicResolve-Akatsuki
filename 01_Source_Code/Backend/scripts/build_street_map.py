"""Build a local vector layer from a Geofabrik Western Zone OSM PBF.

Run from the repository root with osmium and shapely in a separate environment.
Only public transport, road, water and place features are exported.
"""

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import osmium
from shapely import LineString, Polygon, contains_xy, prepare, union_all

outlines = json.loads(Path("../Database/fixtures/nanded-outlines.json").read_text())
district = union_all(
    [
        Polygon(
            [
                (float(x), float(y))
                for x, y in re.findall(r"(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", part)
            ]
        ).buffer(0)
        for path in outlines.values()
        for part in re.split(r"[Mm]", path)
        if len(re.findall(r"(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)", part)) >= 3
    ]
).buffer(4)
prepare(district)
layers = defaultdict(list)
places = set()


def project(loc):
    return (loc.lon - 76.8) * 1000 / 1.85, (19.99 - loc.lat) * 1000 / 1.74


def nearby(x, y):
    return 0 <= x <= 1000 and 0 <= y <= 1000 and contains_xy(district, x, y)


def label(rank, xy, tags):
    name = tags.get("name:en") or tags.get("name") or tags.get("ref")
    if not name or len(name) > 65 or not nearby(*xy):
        return
    places.add((rank, round(xy[0], 3), round(xy[1], 3), name, tags.get("name:mr", "")))


def add(layer, points, cell):
    key = layer, int(points[0][0] // cell), int(points[0][1] // cell)
    layers[key].append(points)


def extract(source):
    stream = (
        osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY)
        .with_locations("sparse_mem_array")
        .with_filter(
            osmium.filter.KeyFilter(
                "place",
                "highway",
                "waterway",
                "railway",
                "amenity",
                "natural",
                "leisure",
            )
        )
    )
    for obj in stream:
        if obj.is_node():
            x, y = project(obj.location)
            if not nearby(x, y):
                continue
            tags = obj.tags
            if tags.get("place") in {
                "town",
                "village",
                "suburb",
                "neighbourhood",
                "hamlet",
                "locality",
            }:
                label(
                    1 if tags["place"] in {"town", "village", "suburb"} else 2,
                    (x, y),
                    tags,
                )
            elif tags.get("railway") == "station" or tags.get("amenity") in {
                "school",
                "hospital",
                "college",
                "bus_station",
                "police",
                "townhall",
                "library",
                "marketplace",
                "post_office",
            }:
                label(3, (x, y), tags)
            continue
        if len(obj.nodes) < 2 or not obj.nodes[0].location.valid():
            continue
        x, y = project(obj.nodes[0].location)
        if not (-40 < x < 1040 and -40 < y < 1040):
            continue
        tags = obj.tags
        road = tags.get("highway", "").split("_link")[0]
        if road in {"motorway", "trunk", "primary", "secondary"}:
            kind = "main"
        elif road in {"unclassified", "tertiary"}:
            kind = "road"
        elif road in {
            "residential",
            "service",
            "living_street",
            "pedestrian",
            "track",
            "path",
            "footway",
            "cycleway",
        }:
            kind = "lane"
        elif tags.get("waterway") in {"river", "canal", "stream"}:
            kind = "river" if tags["waterway"] == "river" else "stream"
        elif tags.get("railway") == "rail":
            kind = "rail"
        elif tags.get("natural") == "water" and obj.is_closed():
            kind = "lake"
        elif tags.get("leisure") == "park" and obj.is_closed():
            kind = "park"
        elif tags.get("amenity") in {
            "school",
            "hospital",
            "college",
            "bus_station",
            "police",
            "townhall",
            "library",
            "marketplace",
            "post_office",
        }:
            label(3, (x, y), tags)
            continue
        else:
            continue
        coords = [project(n.location) for n in obj.nodes if n.location.valid()]
        if len(coords) < 2 or not any(
            nearby(*coords[i]) for i in (0, len(coords) // 2, -1)
        ):
            continue
        line = LineString(coords)
        mid = coords[len(coords) // 2]
        if kind in {"main", "road", "lane", "lake", "park", "river"}:
            label(4 if kind == "lane" else 2, mid, tags)
        if kind in {"main", "river", "rail"}:
            add(
                kind + "Overview",
                list(line.simplify(0.38, preserve_topology=False).coords),
                125,
            )
        if kind == "lake" and line.length > 10:
            add("lakeOverview", list(line.simplify(0.25).coords), 125)
        simplified = list(line.simplify(0.008, preserve_topology=False).coords)
        for start in range(0, len(simplified) - 1, 96):
            add(kind, simplified[start : start + 97], 12.5)


def encode(paths):
    segments = []
    bounds = [1000, 1000, 0, 0]
    for points in paths:
        first = True
        px = py = 0
        for x, y in points:
            bounds = [
                min(bounds[0], x),
                min(bounds[1], y),
                max(bounds[2], x),
                max(bounds[3], y),
            ]
            a, b = round(x * 100), round(y * 100)
            if first:
                segments.append(f"M{a},{b}l")
                first = False
            else:
                segments.append(f"{a - px},{b - py} ")
            px, py = a, b
    return [*[round(x, 2) for x in bounds], "".join(segments)]


if __name__ == "__main__":
    extract(sys.argv[1])
    tiles = [[kind, *encode(paths)] for (kind, _, _), paths in sorted(layers.items())]
    with Path("../Frontend/packages/design/streets.generated.ts").open("w") as out:
        out.write(
            "// © OpenStreetMap contributors, ODbL 1.0. Generated by scripts/build_street_map.py. See docs/map.md.\n"
        )
        for key, items, kind in [
            ("tiles", tiles, "string,number,number,number,number,string"),
            ("places", sorted(places), "number,number,number,string,string"),
        ]:
            out.write(f"// prettier-ignore\nexport const {key}: [{kind}][] = [\n")
            for item in items:
                out.write(
                    json.dumps(item, ensure_ascii=False, separators=(",", ":")) + ",\n"
                )
            out.write("];\n")
    print(len(tiles), "tiles", len(places), "labels")
