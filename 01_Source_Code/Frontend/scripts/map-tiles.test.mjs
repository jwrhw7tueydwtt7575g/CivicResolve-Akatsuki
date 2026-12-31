import test from "node:test";
import assert from "node:assert/strict";
import {
  latLonToMercator,
  mercatorToLatLon,
  project,
  unproject,
  projectPath,
  tileGrid,
  clusters,
} from "../packages/design/mapTiles.ts";
import { tileOrigin } from "../packages/design/tileOrigin.mjs";
const template = "https://tiles.example.org/{z}/{x}/{y}";
test("Web Mercator road vertices, pins, and tile positions coincide", () => {
  const [x, y] = latLonToMercator(19.16, 77.32);
  const [lat, lon] = mercatorToLatLon(x, y);
  assert.ok(Math.abs(lat - 19.16) < 1e-10 && Math.abs(lon - 77.32) < 1e-10);
  const [a, b] = project({ lat, lon }, true);
  const frame = { left: a - 1, top: b - 1, size: 2 };
  const tile = tileGrid(frame, 700, template, 18).find(
    (t) => a >= t.x && a < t.x + t.size && b >= t.y && b < t.y + t.size,
  );
  const [z, i, j] = tile.url.split("/").slice(-3).map(Number);
  assert.ok(Math.abs((a - tile.x) / tile.size - (x * 2 ** z - i)) < 1e-8);
  assert.ok(Math.abs((b - tile.y) / tile.size - (y * 2 ** z - j)) < 1e-8);
  const path = projectPath("M200,300l5,80 4,-25M100,250", 100);
  const coords = path.match(/-?[\d.]+/g).map(Number);
  assert.ok(
    Math.abs(
      (coords[1] + coords[3] + coords[5]) / 100 -
        project(unproject(2.09, 3.55, false), true)[1],
    ) < 0.00001,
  );
  assert.equal(
    clusters(
      [
        { lat, lon },
        { lat, lon },
      ],
      frame,
      700,
      true,
    )[0].items.length,
    2,
  );
});
test("CSP accepts just a concrete HTTPS XYZ origin", () => {
  assert.equal(tileOrigin(template), "https://tiles.example.org");
  for (const v of [
    "",
    template.replace("https", "http"),
    template.replace("tiles", "*"),
    template.replace("tiles", "user@tiles"),
    "https://example.org/",
  ])
    assert.equal(tileOrigin(v), "");
});

test("report fit keeps Nanded visible without fabricating town locations", async () => {
  const { reportFrame, project } =
    await import("../packages/design/mapTiles.ts");
  const pins = [
    { lat: 19.16, lon: 77.31 },
    { lat: 19.18, lon: 77.32 },
  ];
  const f = reportFrame(pins);
  assert.ok(f.size <= 31.25);
  for (const p of pins) {
    const [x, y] = project(p, false);
    assert.ok(
      x > f.left && y > f.top && x < f.left + f.size && y < f.top + f.size,
    );
  }
  assert.deepEqual(reportFrame([]), { left: 0, top: 0, size: 1000 });
});
