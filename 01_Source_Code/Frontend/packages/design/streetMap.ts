import type { Locale } from "./index";
import {
  nandedTalukas,
  zoneAliasesFor,
  initialPinFrame,
  attribution,
  type MapWindow,
} from "./nandedMap.ts";
import { tiles, places } from "./streets.generated.ts";

export { attribution, type MapWindow };
export const minSpan = 1000 / 512;
export function focusMap(x: number, y: number, size = 15.625): MapWindow {
  const edge = (n: number) => Math.max(0, Math.min(1000 - size, n - size / 2));
  return { left: edge(x), top: edge(y), size };
}
type Place = {
  x: number;
  y: number;
  label: string;
  rank: number;
  alias: string;
};
function towns(lang: Locale): Place[] {
  return nandedTalukas.map((t) => ({
    x: t.x,
    y: t.y,
    label: t.names[lang],
    rank: 0,
    alias: zoneAliasesFor(t.zone).join(" "),
  }));
}
function point(
  [rank, x, y, name, mr]: (typeof places)[number],
  lang: Locale,
): Place {
  return {
    rank,
    x,
    y,
    label: lang !== "en" && mr ? mr : name,
    alias: name + " " + mr,
  };
}
export function placeSearch(q: string, lang: Locale) {
  const key = q.trim().toLowerCase();
  if (!key) return [];
  const results = towns(lang).filter((p) =>
    p.alias.toLowerCase().includes(key),
  );
  if (key.length >= 2) {
    for (const row of places) {
      if (!row[3].toLowerCase().includes(key) && !row[4].includes(key))
        continue;
      const p = point(row, lang);
      if (
        results.some(
          (r) => r.label === p.label && Math.hypot(r.x - p.x, r.y - p.y) < 6,
        )
      )
        continue;
      results.push(p);
      if (results.length >= 60) break;
    }
  }
  const score = (p: Place) =>
    p.label.toLowerCase() === key
      ? 0
      : p.alias.toLowerCase().startsWith(key)
        ? 1
        : 2;
  return results
    .sort((a, b) => score(a) - score(b) || a.rank - b.rank)
    .slice(0, 6);
}
const styles = [
  ["park", "#a6d59b", 0],
  ["lake", "#88c8eb", 0],
  ["stream", "#6eb8dc", 0.9],
  ["river", "#52aada", 2.8],
  ["rail", "#807883", 1.3],
  ["lane", "#bac2c4", 1.9],
  ["road", "#c8ab76", 2.9],
  ["main", "#bf8543", 4],
  ["lane", "#ffffff", 1],
  ["road", "#fff7d9", 1.8],
  ["main", "#ffcf79", 2.6],
] as const;

export function streetScene(
  frame: MapWindow,
  lang: Locale,
  showTowns: boolean,
  px: number,
) {
  const { left, top, size } = frame;
  const right = left + size,
    bottom = top + size;
  const scale = size / px;
  const paths = new Map<string, string[]>();
  for (const [id, x0, y0, x1, y1, path] of tiles) {
    if (x0 > right || x1 < left || y0 > bottom || y1 < top) continue;
    const overview = id.endsWith("Overview");
    const layer = id.replace("Overview", "");
    if (size > 260 ? !overview : overview) continue;
    if (size > 65 && ["stream", "park", "lane"].includes(layer)) continue;
    if (size > 135 && layer === "road") continue;
    const bucket = paths.get(layer) ?? [];
    bucket.push(path);
    paths.set(layer, bucket);
  }
  const strokes = styles.flatMap(([layer, color, width]) => {
    const parts = paths.get(layer);
    if (!parts) return [];
    return [
      {
        layer,
        color,
        width: width * scale * 100 * (size > 260 ? 0.55 : size > 65 ? 0.72 : 1),
        d: parts.join(""),
      },
    ];
  });
  const labels: (Place & { tx: number; ty: number })[] = [];
  const obstacles: number[][] = [];
  const candidates = showTowns ? towns(lang) : [];
  if (size <= 260)
    for (const row of places) {
      if (row[1] < left || row[1] > right || row[2] < top || row[2] > bottom)
        continue;
      if (
        (row[0] > 1 && size > 100) ||
        (row[0] > 2 && size > 35) ||
        (row[0] === 4 && size > 12)
      )
        continue;
      candidates.push(point(row, lang));
    }
  for (const item of candidates) {
    const { x, y, label, rank } = item;
    if (
      x < left ||
      x > right ||
      y < top ||
      y > bottom ||
      labels.some((l) => l.label === label)
    )
      continue;
    const w = Math.max(15, label.length * (rank ? 3.1 : 3.65)) * scale;
    const h = 8 * scale;
    for (const [dx, dy] of [
      [0, -13],
      [0, 14],
      [w / scale + 6, 0],
      [-w / scale - 6, 0],
      [0, -28],
      [0, 29],
    ]) {
      const tx = x + dx * scale,
        ty = y + dy * scale;
      if (tx - w < left || tx + w > right || ty - h < top || ty + h > bottom)
        continue;
      if (
        obstacles.some(
          ([ax, ay, aw]) =>
            Math.abs(tx - ax) < w + aw + 3 * scale && Math.abs(ty - ay) < h * 2,
        )
      )
        continue;
      obstacles.push([tx, ty, w]);
      labels.push({ ...item, tx, ty });
      break;
    }
    if (labels.length >= 36) break;
  }
  return { strokes, labels, scale };
}
