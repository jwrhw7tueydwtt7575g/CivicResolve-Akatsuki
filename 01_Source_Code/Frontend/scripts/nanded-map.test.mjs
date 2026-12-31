import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DISTRICT_BBOX,
  nandedTalukas,
  initialPinFrame,
  pinControls,
  projectLatLon,
  resolvePin,
  resolveTaluka,
  snapPin,
  unprojectPoint,
  validPin,
  zoneAliasesFor,
} from "../packages/design/nandedMap.ts";

test("projection round-trips every town centre inside the viewbox", () => {
  for (const [lat, lon] of [
    [19.16023, 77.31497],
    [19.21933, 77.66962],
    [18.54829, 77.57695],
  ]) {
    const [x, y] = projectLatLon(lat, lon);
    const [lat2, lon2] = unprojectPoint(x, y);
    assert.ok(Math.abs(lat2 - lat) < 1e-6 && Math.abs(lon2 - lon) < 1e-6);
    assert.ok(x > 0 && x < 1000 && y > 0 && y < 1000);
  }
});

test("resolveTaluka uses polygon containment and nearest-centre fallback", () => {
  assert.equal(resolvePin(19.16023, 77.31497), "Nanded");
  assert.equal(resolvePin(19.21933, 77.66962), "Bhokar");
  assert.equal(resolvePin(18.54829, 77.57695), "Degloor");
  // Polygon containment: Nanded town point lies inside its outline.
  const [nx, ny] = projectLatLon(19.16023, 77.31497);
  assert.equal(resolveTaluka(nx, ny), "Nanded");
});

test("out-of-district and invalid pins are rejected", () => {
  assert.equal(validPin(28.6, 77.2), false); // Delhi
  assert.equal(resolvePin(28.6, 77.2), null);
  assert.equal(resolvePin(Number.NaN, 77.3), null);
  const [x, y] = projectLatLon(DISTRICT_BBOX.latMin - 1, 77.3);
  assert.equal(resolveTaluka(x, y), null);
  assert.equal(resolveTaluka(-50, 1200), null);
});

test("Degloor alias देगळूर resolves in display aliases without duplicates", () => {
  const aliases = zoneAliasesFor("Degloor");
  assert.ok(aliases.includes("देगळूर"));
  assert.ok(aliases.includes("देगलूर"));
  assert.ok(aliases.includes("Degloor"));
  assert.equal(new Set(aliases).size, aliases.length);
});

test("public snapPin uses a coarse grid and never returns raw coordinates", () => {
  assert.deepEqual(snapPin(19.16423, 77.31697), [19.16, 77.32]);
  assert.deepEqual(snapPin(19.16493, 77.31611), [19.16, 77.32]);
  const [a, b] = snapPin(19.16023, 77.31497);
  assert.equal(a, 19.16);
  assert.equal(b, 77.31);
  assert.notEqual(a, 19.16023);
});

test("API and clients use identical taluka paths", () => {
  const paths = JSON.parse(
    readFileSync(
      new URL("../../Database/fixtures/nanded-outlines.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(
    paths,
    Object.fromEntries(nandedTalukas.map((t) => [t.zone, t.path])),
  );
  assert.equal(resolvePin(19.18, 77.4), "Mudkhed");
});

test("zoom around the pin, pan within the map and reset", () => {
  function action(frame, icon) {
    return pinControls(frame, "en", [870, 250]).find((a) => a.icon === icon)
      .next;
  }
  const zoom = action(initialPinFrame, "+");
  assert.deepEqual(zoom, { left: 500, top: 0, size: 500 });
  assert.equal(action(zoom, "→").left, 500);
  assert.ok(action(zoom, "↓").top > 0);
  assert.deepEqual(action(zoom, "↺"), initialPinFrame);
});
