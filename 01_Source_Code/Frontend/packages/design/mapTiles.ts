import { projectLatLon, unprojectPoint, type MapWindow } from "./nandedMap.ts";
export type Point = { lat: number; lon: number };
export type GeoTag = Point & {
  accuracy_m?: number | null;
  location_source: "gps" | "pin" | "exif";
  captured_at: string;
};
export type Marker = Point & {
  id: string;
  label: string;
  color: string;
  ink?: string;
  symbol: string;
  approximate?: boolean;
  priority?: number;
};
export const focusMap = (x: number, y: number, size = 15.625) => ({
  left: x - size / 2,
  top: y - size / 2,
  size,
});
// Fit scoped reports in the same district coordinates as the vector renderer.
// Leave room for controls and avoid zooming past street level on a single pin.
export function reportFrame(markers: Marker[]): MapWindow {
  if (!markers.length) return { left: 0, top: 0, size: 1000 };
  let minX = 1000,
    minY = 1000,
    maxX = 0,
    maxY = 0;
  for (const marker of markers) {
    const [x, y] = project(marker, false);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const size = Math.min(
    1000,
    Math.max(15.625, 2 * (maxY - minY), 1.45 * (maxX - minX)),
  );
  const bound = (n: number) => Math.max(0, Math.min(1000 - size, n));
  return {
    size,
    left: bound((minX + maxX - size) / 2),
    top: bound((minY + maxY - size) / 2),
  };
}
const rad = Math.PI / 180;
export function distanceM(a: Point, b: Point) {
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
            Math.cos(a.lat * rad) *
              Math.cos(b.lat * rad) *
              Math.sin(((a.lon - b.lon) * rad) / 2) ** 2,
        ),
      ),
    )
  );
}
// World fractions, independent of the provider's tile size.
export function latLonToMercator(lat: number, lon: number): [number, number] {
  return [
    (lon + 180) / 360,
    (1 -
      Math.asinh(
        Math.tan(Math.max(-85.05112878, Math.min(85.05112878, lat)) * rad),
      ) /
        Math.PI) /
      2,
  ];
}
export function mercatorToLatLon(x: number, y: number): [number, number] {
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / rad, x * 360 - 180];
}
const world = 360000 / 1.85;
const [west, north] = latLonToMercator(19.99, 76.8);
export function project(p: Point, online: boolean): [number, number] {
  if (!online) return projectLatLon(p.lat, p.lon);
  const [x, y] = latLonToMercator(p.lat, p.lon);
  return [(x - west) * world, (y - north) * world];
}
export function unproject(x: number, y: number, online: boolean) {
  const [lat, lon] = online
    ? mercatorToLatLon(west + x / world, north + y / world)
    : unprojectPoint(x, y);
  return { lat, lon };
}
export function mercatorY(y: number) {
  return project(unproject(0, y, false), true)[1];
}
// Generated street paths use absolute M then relative l in hundredths of a unit.
// District paths use absolute coordinate pairs with independent M rings.
export function projectPath(d: string, units = 1) {
  let relative = false,
    y = 0;
  return d.replace(/[Ml]|(-?[\d.]+),(-?[\d.]+)/g, (token, x, dy) => {
    if (!x) {
      relative = token === "l";
      return token;
    }
    const old = relative ? y : 0;
    y = old + Number(dy);
    return (
      x +
      "," +
      ((mercatorY(y / units) - mercatorY(old / units)) * units).toFixed(4)
    );
  });
}
export function tileGrid(
  f: MapWindow,
  px: number,
  template: string,
  maxZoom: number,
) {
  if (
    !Number.isFinite(f.size) ||
    f.size <= 0 ||
    !Number.isFinite(px) ||
    px <= 0
  )
    return [];
  const z = Math.max(
    0,
    Math.min(
      Number.isInteger(maxZoom) && maxZoom > 0 ? maxZoom : 18,
      22,
      Math.ceil(Math.log2((world * px) / f.size / 256)),
    ),
  );
  const limit = 2 ** z;
  const size = world / limit;
  const x0 = Math.max(0, Math.floor((f.left + west * world) / size)),
    y0 = Math.max(0, Math.floor((f.top + north * world) / size));
  const tiles = [];
  for (
    let i = x0;
    i < limit && i * size - west * world < f.left + f.size && tiles.length < 64;
    i++
  )
    for (
      let j = y0;
      j < limit &&
      j * size - north * world < f.top + f.size &&
      tiles.length < 64;
      j++
    )
      tiles.push({
        x: i * size - west * world,
        y: j * size - north * world,
        size,
        url: template
          .replaceAll("{z}", String(z))
          .replaceAll("{x}", String(i))
          .replaceAll("{y}", String(j)),
      });
  return tiles;
}
export function clusters(
  markers: Marker[],
  frame: MapWindow,
  px: number,
  online: boolean,
) {
  const result: { x: number; y: number; items: Marker[] }[] = [];
  for (const pin of markers) {
    const [x, y] = project(pin, online);
    if (
      x < frame.left ||
      y < frame.top ||
      x > frame.left + frame.size ||
      y > frame.top + frame.size
    )
      continue;
    const hit = result.find(
      (c) =>
        Boolean(c.items[0].approximate) === Boolean(pin.approximate) &&
        (Math.hypot(c.x - x, c.y - y) * px) / frame.size < 44,
    );
    if (hit) hit.items.push(pin);
    else result.push({ x, y, items: [pin] });
  }
  return result;
}
