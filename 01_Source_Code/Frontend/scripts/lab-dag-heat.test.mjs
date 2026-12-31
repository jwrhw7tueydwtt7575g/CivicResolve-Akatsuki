import test from "node:test";
import assert from "node:assert/strict";
import {
  groupTasksByRef,
  hotspotHeat,
  layoutTaskDag,
  taskNodeTone,
} from "../packages/contracts/labVisual.ts";

function makeTask(overrides = {}) {
  return {
    ref: "CR-PIPE-1",
    id: overrides.id ?? "t-" + (overrides.name ?? "water"),
    name: "water",
    dept: "D022",
    status: "ready",
    frozen: false,
    history: [],
    ...overrides,
  };
}

test("groupTasksByRef preserves case order and sorts primary then name without mutating", () => {
  const input = [
    makeTask({ ref: "CR-B", name: "road", dept: "D021", primary: false }),
    makeTask({ ref: "CR-A", name: "water", dept: "D022", primary: false }),
    makeTask({ ref: "CR-B", name: "electric", dept: "D005", primary: true }),
    makeTask({ ref: "CR-A", name: "electric", dept: "D005", primary: false }),
  ];
  const snapshot = structuredClone(input);
  const grouped = groupTasksByRef(input);
  assert.deepEqual(input, snapshot);
  assert.deepEqual(
    grouped.map((g) => g.ref),
    ["CR-B", "CR-A"],
  );
  assert.deepEqual(
    grouped[0].tasks.map((t) => t.name),
    ["electric", "road"],
  );
  assert.deepEqual(
    grouped[1].tasks.map((t) => t.name),
    ["electric", "water"],
  );
});

test("taskNodeTone precedence favors frozen and includes non-color symbols", () => {
  assert.equal(
    taskNodeTone(makeTask({ frozen: true, status: "done" })).symbol,
    "⚠",
  );
  assert.equal(
    taskNodeTone(makeTask({ frozen: true, status: "done" })).statusLabel,
    "Frozen",
  );
  assert.equal(taskNodeTone(makeTask({ status: "done" })).symbol, "✓");
  assert.equal(taskNodeTone(makeTask({ status: "dismissed" })).symbol, "—");
  assert.equal(taskNodeTone(makeTask({ status: "in_progress" })).symbol, "●");
  assert.equal(taskNodeTone(makeTask({ status: "ready" })).symbol, "→");
  assert.equal(taskNodeTone(makeTask({ status: "blocked" })).symbol, "⏸");
  assert.equal(taskNodeTone(makeTask({ status: "proposed" })).symbol, "?");
});

test("layoutTaskDag ranks dependencies and flips edge blocked/active states", () => {
  const base = [
    makeTask({ name: "water", dept: "D022", status: "ready" }),
    makeTask({ name: "electric", dept: "D005", status: "ready" }),
    makeTask({
      name: "road",
      dept: "D021",
      status: "blocked",
      depends: "water",
    }),
  ];
  const l1 = layoutTaskDag(base);
  const col = (name) => l1.nodes.find((n) => n.task.name === name)?.col;
  assert.equal(col("water"), 0);
  assert.equal(col("electric"), 0);
  assert.equal(col("road"), 1);
  assert.equal(l1.edges.length, 1);
  assert.equal(l1.edges[0].from, "water");
  assert.equal(l1.edges[0].to, "road");
  assert.equal(l1.edges[0].blocked, true);
  assert.equal(l1.edges[0].active, false);
  assert.ok(l1.viewBox.width > 0 && l1.viewBox.height > 0);

  for (const doneStatus of ["done", "dismissed"]) {
    const l2 = layoutTaskDag([
      makeTask({ name: "water", dept: "D022", status: doneStatus }),
      makeTask({
        name: "road",
        dept: "D021",
        status: "ready",
        depends: "water",
      }),
    ]);
    assert.equal(l2.edges[0].blocked, false);
    assert.equal(l2.edges[0].active, true);
  }
});

test("layoutTaskDag handles empty, missing dependency, and cycles safely", () => {
  const empty = layoutTaskDag([]);
  assert.deepEqual(empty.nodes, []);
  assert.ok(empty.viewBox.width > 0 && empty.viewBox.height > 0);

  const missing = layoutTaskDag([
    makeTask({ name: "road", depends: "nonexistent", status: "ready" }),
  ]);
  assert.equal(missing.nodes[0].col, 0);
  assert.equal(missing.edges.length, 0);

  const cycle = layoutTaskDag([
    makeTask({ name: "a", depends: "b", status: "blocked" }),
    makeTask({ name: "b", depends: "a", status: "blocked" }),
    makeTask({ name: "self", depends: "self", status: "blocked" }),
  ]);
  assert.equal(cycle.nodes.length, 3);
  assert.ok(cycle.viewBox.width > 0 && cycle.viewBox.height > 0);
});

test("hotspotHeat aggregates deterministically, ignores unknown zones, and propagates simulated", () => {
  assert.deepEqual(hotspotHeat([]), []);

  const spots = [
    {
      scheduled: false,
      zone: "Nanded",
      category: "C001",
      recurring: true,
      simulated: true,
      cases: [
        {
          ref: "CR-1",
          at: "2026-12-01",
          repair: "2026-12-02",
          state: "CLOSED",
        },
        { ref: "CR-2", at: "2026-12-20", state: "OPEN" },
      ],
    },
    {
      scheduled: false,
      zone: "Bhokar",
      category: "C004",
      recurring: false,
      simulated: false,
      cases: [
        { ref: "CR-3", at: "2026-12-10", state: "OPEN" },
        { ref: "CR-4", at: "2026-12-11", state: "OPEN" },
      ],
    },
    {
      scheduled: false,
      zone: "UnknownTaluka",
      category: "C001",
      recurring: true,
      cases: [{ ref: "CR-5", at: "2026-12-12", state: "OPEN" }],
    },
  ];
  const snapshot = structuredClone(spots);
  const heat = hotspotHeat(spots);
  assert.deepEqual(spots, snapshot);
  assert.equal(heat.length, 2);
  const bhokar = heat.find((h) => h.zone === "Bhokar");
  const nanded = heat.find((h) => h.zone === "Nanded");
  assert.ok(bhokar && nanded);
  // Nanded raw = 3 + 0 + 0.5 = 3.5; Bhokar raw = 0 + 1 + 0.5 = 1.5; maxRaw = 4
  assert.equal(nanded.intensity, 3.5 / 4);
  assert.equal(nanded.tier, "critical");
  assert.equal(nanded.color, "#b91c1c");
  assert.equal(nanded.simulated, true);
  assert.equal(bhokar.intensity, 1.5 / 4);
  assert.equal(bhokar.tier, "elevated");
  assert.equal(bhokar.color, "#f59e0b");
  assert.equal(bhokar.simulated, false);
  for (const h of heat) {
    assert.ok(h.intensity >= 0 && h.intensity <= 1);
    assert.equal("refs" in h, false);
  }
});
