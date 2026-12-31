import assert from "node:assert/strict";
import test from "node:test";
import {
  distribution,
  exampleGroups,
  issueColor,
  queueStats,
  queueView,
} from "../packages/design/charts.ts";
import { nandedTalukas } from "../packages/design/nandedMap.ts";

test("all taluka examples have consistent, localized issue colors and exact percentage totals", () => {
  for (const { zone } of nandedTalukas) {
    for (const lang of ["en", "mr", "hi"]) {
      const { slices, total } = distribution(exampleGroups(zone), lang);
      assert.equal(slices.length, 4);
      assert.equal(
        slices.reduce((sum, row) => sum + row.percent, 0),
        100,
      );
      assert.equal(
        slices.reduce((sum, row) => sum + row.count, 0),
        total,
      );
      for (const row of slices) {
        assert.equal(row.color, issueColor(row.category));
        assert.ok(!row.path.includes("NaN"));
        if (lang !== "en") assert.match(row.label, /[ऀ-ॿ]/u);
      }
    }
  }
  assert.deepEqual(exampleGroups("unknown"), []);
});
test("small groups never contribute to the total, slices, or Other", () => {
  const protectedGroups = [
    { category: "x", count: 2 },
    { category: "y", count: 1 },
  ];
  assert.deepEqual(distribution(protectedGroups, "en"), {
    total: 0,
    slices: [],
  });
  const many = Array.from({ length: 8 }, (_, i) => ({
    category: "c" + i,
    count: 3 + i,
  }));
  const chart = distribution([...many, ...protectedGroups], "en");
  assert.equal(chart.total, 52);
  assert.equal(chart.slices.length, 6);
  assert.equal(chart.slices.at(-1).count, 12);
  const single = distribution([many[0]], "en").slices[0];
  assert.equal(single.percent, 100);
  assert.equal(single.path.match(/A47/g).length, 2);
});
test("staff counts use filtered eligible cases, partition stages and suppress small buckets", () => {
  const row = { category: "C004", state: "ASSIGNED" };
  const three = (attrs) =>
    Array.from({ length: 3 }, () => ({ ...row, ...attrs }));
  const cases = [
    ...three({}),
    ...three({ sla: { step: "breach" } }),
    ...three({ state: "RESOLVED" }),
    ...three({ hidden: true }),
    ...three({ restricted: true }),
    { category: "C003", state: "CLOSED" },
  ];
  const stats = queueStats(cases, new Map(), "en");
  assert.deepEqual(
    stats.bars.map((b) => [b.id, b.count]),
    [
      ["open", 3],
      ["overdue", 3],
      ["waiting", 3],
    ],
  );
  assert.deepEqual(
    stats.groups.map((g) => [g.category, g.count]),
    [["C004", 9]],
  );
  assert.equal(queueView(cases, new Map(), "en", "Nanded", true).sample, false);
  const blank = queueView([], new Map(), "en", "Nanded", false);
  assert.equal(blank.empty, true);
  assert.equal(blank.sample, false);
  assert.deepEqual(blank.groups, []);
  assert.equal(queueView([], new Map(), "en", "Nanded", true).sample, true);
});
