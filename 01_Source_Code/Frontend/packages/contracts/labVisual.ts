import { nandedTalukas } from "../design/nandedMap.ts";

export type Task = {
  notified_depts?: string[];
  notified_at?: string | null;
  external_alert_queued?: boolean;
  dependencies?: string[];
  ref: string;
  id: string;
  name: string;
  dept: string;
  owner?: string;
  deadline?: string;
  status: string;
  frozen: boolean;
  primary?: boolean;
  verification?: string;
  basis?: string;
  review_reason?: string;
  revision?: number;
  depends?: string;
  history: {
    from: string;
    to: string;
    reason: string;
    at?: string;
    state_hash?: string;
  }[];
};

export type Hot = {
  scheduled: boolean;
  zone: string;
  category: string;
  recurring: boolean;
  simulated?: boolean;
  cases: { ref: string; at: string; repair?: string; state: string }[];
};

export type TaskTone = {
  fill: string;
  stroke: string;
  ink: string;
  symbol: string;
  statusLabel: string;
};

export type TaskDagNode = {
  task: Task;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
  tone: TaskTone;
};

export type TaskDagEdge = {
  id: string;
  from: string;
  to: string;
  blocked: boolean;
  active: boolean;
  label: string;
};

export type TaskDagLayout = {
  nodes: TaskDagNode[];
  edges: TaskDagEdge[];
  viewBox: { width: number; height: number };
};

export type HeatZone = {
  zone: string;
  lat: number;
  lon: number;
  groups: number;
  recurring: number;
  cases: number;
  intensity: number;
  tier: "watch" | "elevated" | "critical";
  color: string;
  label: string;
  simulated: boolean;
};

export function groupTasksByRef(
  tasks: Task[],
): { ref: string; tasks: Task[] }[] {
  const order: string[] = [];
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    let bucket = groups.get(task.ref);
    if (!bucket) {
      bucket = [];
      groups.set(task.ref, bucket);
      order.push(task.ref);
    }
    bucket.push(task);
  }
  return order.map((ref) => ({
    ref,
    tasks: [...(groups.get(ref) ?? [])].sort((a, b) => {
      const pa = a.primary === true ? 0 : 1;
      const pb = b.primary === true ? 0 : 1;
      if (pa !== pb) return pa - pb;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    }),
  }));
}

export function taskNodeTone(task: Task): TaskTone {
  if (task.frozen) {
    return {
      fill: "#fef2f2",
      stroke: "#b91c1c",
      ink: "#7f1d1d",
      symbol: "⚠",
      statusLabel: "Frozen",
    };
  }
  if (task.status === "done") {
    return {
      fill: "#e7f6f2",
      stroke: "#0f766e",
      ink: "#114b46",
      symbol: "✓",
      statusLabel: "done",
    };
  }
  if (task.status === "dismissed") {
    return {
      fill: "#f1f5f4",
      stroke: "#64748b",
      ink: "#334155",
      symbol: "—",
      statusLabel: "dismissed",
    };
  }
  if (task.status === "in_progress") {
    return {
      fill: "#eff6ff",
      stroke: "#1d4ed8",
      ink: "#1e3a8a",
      symbol: "●",
      statusLabel: "in progress",
    };
  }
  if (task.status === "ready") {
    return {
      fill: "#ecfdf5",
      stroke: "#00695f",
      ink: "#064e3b",
      symbol: "→",
      statusLabel: "ready",
    };
  }
  if (task.status === "blocked") {
    return {
      fill: "#f3f6f6",
      stroke: "#64748b",
      ink: "#334155",
      symbol: "⏸",
      statusLabel: "blocked",
    };
  }
  if (task.status === "proposed") {
    return {
      fill: "#fffbeb",
      stroke: "#b45309",
      ink: "#78350f",
      symbol: "?",
      statusLabel: "proposed",
    };
  }
  return {
    fill: "#f8fafc",
    stroke: "#475569",
    ink: "#1e293b",
    symbol: "○",
    statusLabel: task.status.replaceAll("_", " ") || "open",
  };
}

export function layoutTaskDag(
  tasks: Task[],
  options?: {
    nodeWidth?: number;
    nodeHeight?: number;
    gapX?: number;
    gapY?: number;
    padding?: number;
  },
): TaskDagLayout {
  const nodeWidth = options?.nodeWidth ?? 164;
  const nodeHeight = options?.nodeHeight ?? 64;
  const gapX = options?.gapX ?? 56;
  const gapY = options?.gapY ?? 14;
  const padding = options?.padding ?? 12;
  if (!tasks.length) {
    return {
      nodes: [],
      edges: [],
      viewBox: {
        width: Math.max(1, nodeWidth + padding * 2),
        height: Math.max(1, nodeHeight + padding * 2),
      },
    };
  }
  const byName = new Map<string, Task>();
  for (const task of tasks) {
    if (!byName.has(task.name)) byName.set(task.name, task);
  }
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  function rank(name: string): number {
    const cached = memo.get(name);
    if (cached !== undefined) return cached;
    if (visiting.has(name)) return 0;
    const task = byName.get(name);
    if (!task || !task.depends) {
      memo.set(name, 0);
      return 0;
    }
    const deps = (
      task.dependencies?.length ? task.dependencies : task.depends.split(",")
    )
      .map((d) => d.trim())
      .filter((d) => d && byName.has(d));
    if (!deps.length) {
      memo.set(name, 0);
      return 0;
    }
    visiting.add(name);
    let maxParent = 0;
    for (const dep of deps) {
      const r = rank(dep);
      if (r + 1 > maxParent) maxParent = r + 1;
    }
    visiting.delete(name);
    memo.set(name, maxParent);
    return maxParent;
  }

  const columns = new Map<number, Task[]>();
  let maxCol = 0;
  for (const task of tasks) {
    const col = rank(task.name);
    if (col > maxCol) maxCol = col;
    const list = columns.get(col) ?? [];
    list.push(task);
    columns.set(col, list);
  }

  const nodes: TaskDagNode[] = [];
  let maxRows = 1;
  for (let col = 0; col <= maxCol; col++) {
    const list = columns.get(col) ?? [];
    if (list.length > maxRows) maxRows = list.length;
    list.forEach((task, row) => {
      nodes.push({
        task,
        col,
        row,
        x: padding + col * (nodeWidth + gapX),
        y: padding + row * (nodeHeight + gapY),
        width: nodeWidth,
        height: nodeHeight,
        tone: taskNodeTone(task),
      });
    });
  }

  const edges: TaskDagEdge[] = [];
  for (const task of tasks) {
    if (!task.depends) continue;
    const deps = (
      task.dependencies?.length ? task.dependencies : task.depends.split(",")
    )
      .map((d) => d.trim())
      .filter((d) => d && byName.has(d));
    for (const dep of deps) {
      const parent = byName.get(dep)!;
      const active = parent.status === "done" || parent.status === "dismissed";
      const blocked = task.status === "blocked";
      edges.push({
        id: `${parent.name}->${task.name}`,
        from: parent.name,
        to: task.name,
        blocked,
        active,
        label: `${parent.name} → ${task.name}`,
      });
    }
  }

  return {
    nodes,
    edges,
    viewBox: {
      width: Math.max(
        1,
        padding * 2 + (maxCol + 1) * nodeWidth + maxCol * gapX,
      ),
      height: Math.max(
        1,
        padding * 2 + maxRows * nodeHeight + (maxRows - 1) * gapY,
      ),
    },
  };
}

export function hotspotHeat(spots: Hot[]): HeatZone[] {
  const byZone = new Map<string, Hot[]>();
  for (const spot of spots) {
    const list = byZone.get(spot.zone) ?? [];
    list.push(spot);
    byZone.set(spot.zone, list);
  }
  const metrics = nandedTalukas.flatMap((taluka) => {
    const groups = byZone.get(taluka.zone);
    if (!groups?.length) return [];
    const recurring = groups.filter((g) => g.recurring).length;
    const cases = groups.reduce((sum, g) => sum + g.cases.length, 0);
    const simulated = groups.some((g) => Boolean(g.simulated));
    const raw = recurring * 3 + (groups.length - recurring) * 1 + cases * 0.25;
    return [
      {
        zone: taluka.zone,
        lat: taluka.lat,
        lon: taluka.lon,
        groups: groups.length,
        recurring,
        cases,
        simulated,
        raw,
      },
    ];
  });
  const maxRaw = Math.max(4, ...metrics.map((m) => m.raw));
  return metrics.map((m) => {
    const intensity = Math.min(1, m.raw / maxRaw);
    const tier: HeatZone["tier"] =
      intensity >= 0.67 ? "critical" : intensity >= 0.34 ? "elevated" : "watch";
    const color =
      tier === "critical"
        ? "#b91c1c"
        : tier === "elevated"
          ? "#f59e0b"
          : "#fde68a";
    const label = `${m.zone} · ${m.groups} group${m.groups === 1 ? "" : "s"} · ${m.recurring} recurring · ${m.cases} case${m.cases === 1 ? "" : "s"}`;
    return {
      zone: m.zone,
      lat: m.lat,
      lon: m.lon,
      groups: m.groups,
      recurring: m.recurring,
      cases: m.cases,
      intensity,
      tier,
      color,
      label,
      simulated: m.simulated,
    };
  });
}
