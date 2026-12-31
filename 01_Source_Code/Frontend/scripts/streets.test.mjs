import test from "node:test";
import assert from "node:assert/strict";
import {
  placeSearch,
  streetScene,
  focusMap,
} from "../packages/design/streetMap.ts";
import {
  needsAreaPin,
  mapFrame,
  resolveTaluka,
} from "../packages/design/nandedMap.ts";

test("area picker belongs to a supported area follow-up", () => {
  const draft = { category: "C004", missing: ["zone", "affected"] };
  const items = [{ code: "C004", zone: "Nanded" }];
  assert.equal(needsAreaPin(draft, items), true);
  assert.equal(needsAreaPin({ ...draft, missing: ["affected"] }, items), false);
  assert.equal(needsAreaPin(draft, [{ code: "C004", zone: "Outside" }]), false);
});
test("offline search supports local scripts, street labels and town pins", () => {
  const [town] = placeSearch("नांदेड", "mr");
  assert.equal(resolveTaluka(town.x, town.y), "Nanded");
  const [road] = placeSearch("Canal Road", "en");
  assert.equal(resolveTaluka(road.x, road.y), "Nanded");
  assert.deepEqual(placeSearch("   ", "hi"), []);
  const { strokes, labels } = streetScene(
    focusMap(town.x, town.y),
    "en",
    true,
    360,
  );
  assert.ok(strokes.some((s) => s.layer === "lane" && s.d.startsWith("M")));
  assert.ok(labels.length > 1);
  assert.equal(new Set(labels.map((l) => l.label)).size, labels.length);
});
test("zoom and pan stay inside the offline district canvas", () => {
  const { frame } = mapFrame("Nanded", 512, [1000, 0]);
  assert.equal(frame.left + frame.size, 1000);
  assert.equal(frame.top, 0);
  const overview = streetScene(mapFrame("", 1).frame, "en", false, 550);
  assert.ok(overview.strokes.some((s) => s.layer === "main"));
  assert.ok(!overview.strokes.some((s) => s.layer === "lane"));
});
