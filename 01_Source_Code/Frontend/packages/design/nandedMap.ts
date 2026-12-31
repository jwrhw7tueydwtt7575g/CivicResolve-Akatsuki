// Public town references from GeoNames (CC BY 4.0). See docs/map.md.
import { outlines } from "./outlines.ts";
type Town = {
  zone: string;
  names: { en: string; mr: string; hi: string };
  id: keyof typeof outlines;
  lat: number;
  lon: number;
  label: [number, number];
};
export const MAP_VIEWBOX = "0 0 1000 1000";
const towns: Town[] = [
  {
    zone: "Kinwat",
    names: { en: "Kinwat", mr: "किनवट", hi: "किनवट" },
    id: 1266518,
    lat: 19.62557,
    lon: 78.1987,
    label: [836, 208],
  },
  {
    zone: "Mahur",
    names: { en: "Mahur", mr: "महूर", hi: "महूर" },
    id: 1264332,
    lat: 19.84902,
    lon: 77.92416,
    label: [510, 71],
  },
  {
    zone: "Bhokar",
    names: { en: "Bhokar", mr: "भोकर", hi: "भोकर" },
    id: 1275865,
    lat: 19.21933,
    lon: 77.66962,
    label: [574, 436],
  },
  {
    zone: "Umri",
    names: { en: "Umri", mr: "उमरी", hi: "उमरी" },
    id: 1253804,
    lat: 19.0391,
    lon: 77.64539,
    label: [534, 540],
  },
  {
    zone: "Himayatnagar",
    names: { en: "Himayatnagar", mr: "हिमायतनगर", hi: "हिमायतनगर" },
    id: 8442865,
    lat: 19.42495,
    lon: 77.87605,
    label: [732, 322],
  },
  {
    zone: "Ardhapur",
    names: { en: "Ardhapur", mr: "अर्धापूर", hi: "अर्धापुर" },
    id: 1278429,
    lat: 19.28245,
    lon: 77.37245,
    label: [199, 392],
  },
  {
    zone: "Mudkhed",
    names: { en: "Mudkhed", mr: "मुदखेड", hi: "मुदखेड" },
    id: 1262651,
    lat: 19.15657,
    lon: 77.50304,
    label: [364, 515],
  },
  {
    zone: "Dharmabad",
    names: { en: "Dharmabad", mr: "धर्माबाद", hi: "धर्माबाद" },
    id: 1272857,
    lat: 18.89116,
    lon: 77.8494,
    label: [699, 626],
  },
  {
    zone: "Hadgaon",
    names: { en: "Hadgaon", mr: "हदगाव", hi: "हदगांव" },
    id: 1270554,
    lat: 19.49552,
    lon: 77.65863,
    label: [360, 269],
  },
  {
    zone: "Nanded",
    names: { en: "Nanded", mr: "नांदेड", hi: "नांदेड" },
    id: 1261977,
    lat: 19.16023,
    lon: 77.31497,
    label: [173, 472],
  },
  {
    zone: "Biloli",
    names: { en: "Biloli", mr: "बिलोली", hi: "बिलोली" },
    id: 1275601,
    lat: 18.77385,
    lon: 77.72463,
    label: [596, 707],
  },
  {
    zone: "Degloor",
    names: { en: "Degloor", mr: "देगलूर", hi: "देगलूर" },
    id: 1272606,
    lat: 18.54829,
    lon: 77.57695,
    label: [510, 838],
  },
  {
    zone: "Naigaon",
    names: { en: "Naigaon", mr: "नायगाव", hi: "नायगांव" },
    id: 1261570,
    lat: 18.84825,
    lon: 77.531,
    label: [372, 693],
  },
  {
    zone: "Kandhar",
    names: { en: "Kandhar", mr: "कंधार", hi: "कंधार" },
    id: 1268153,
    lat: 18.87312,
    lon: 77.19231,
    label: [146, 676],
  },
  {
    zone: "Loha",
    names: { en: "Loha", mr: "लोहा", hi: "लोहा" },
    id: 1264987,
    lat: 18.94484,
    lon: 77.11553,
    label: [100, 564],
  },
  {
    zone: "Mukhed",
    names: { en: "Mukhed", mr: "मुखेड", hi: "मुखेड" },
    id: 1262591,
    lat: 18.70636,
    lon: 77.36795,
    label: [288, 786],
  },
];

export const nandedTalukas = towns.map((town) => ({
  ...town,
  path: outlines[town.id],
  x: ((town.lon - 76.8) * 1000) / 1.85,
  y: ((19.99 - town.lat) * 1000) / 1.74,
}));
export type Taluka = (typeof nandedTalukas)[number];

export function talukaName(zone: string, lang: "en" | "mr" | "hi"): string {
  const found = nandedTalukas.find((t) => t.zone === zone);
  return found ? found.names[lang] || found.names.en : zone;
}
// Display-only spellings (e.g. Degloor "देगळूर") accepted in search/labels.
export const zoneAliases: Record<string, string[]> = {
  Nanded: ["नांदेड"],
  Ardhapur: ["अर्धापूर", "अर्धापुर"],
  Mudkhed: ["मुदखेड"],
  Bhokar: ["भोकर"],
  Biloli: ["बिलोली"],
  Degloor: ["देगलूर", "देगळूर"],
  Kandhar: ["कंधार"],
  Loha: ["लोहा"],
  Naigaon: ["नायगाव", "नायगांव"],
  Hadgaon: ["हदगाव", "हदगांव"],
  Kinwat: ["किनवट"],
  Mahur: ["महूर"],
  Dharmabad: ["धर्माबाद"],
  Umri: ["उमरी"],
  Himayatnagar: ["हिमायतनगर"],
  Mukhed: ["मुखेड"],
};
export function zoneAliasesFor(zone: string): string[] {
  const town = nandedTalukas.find((t) => t.zone === zone);
  return Array.from(
    new Set([
      zone,
      ...(town ? Object.values(town.names) : []),
      ...(zoneAliases[zone] ?? []),
    ]),
  );
}

// Nanded district bounding box (lat_min, lon_min, lat_max, lon_max), aligned
// with nanded-outlines.json, the SVG [0, 1000] projection and the server.
export const DISTRICT_BBOX = {
  latMin: 18.25,
  lonMin: 76.9,
  latMax: 19.95,
  lonMax: 78.4,
} as const;
export const PIN_GRID = 0.01;

export function validPin(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= DISTRICT_BBOX.latMin &&
    lat <= DISTRICT_BBOX.latMax &&
    lon >= DISTRICT_BBOX.lonMin &&
    lon <= DISTRICT_BBOX.lonMax
  );
}

// Same linear projection the bundled map uses for GeoNames town points.
export function projectLatLon(lat: number, lon: number): [number, number] {
  return [((lon - 76.8) * 1000) / 1.85, ((19.99 - lat) * 1000) / 1.74];
}
export function unprojectPoint(x: number, y: number): [number, number] {
  return [19.99 - (y * 1.74) / 1000, 76.8 + (x * 1.85) / 1000];
}
export function snapPin(lat: number, lon: number): [number, number] {
  return [
    Number((Math.floor(lat / PIN_GRID + 0.5) * PIN_GRID).toFixed(4)),
    Number((Math.floor(lon / PIN_GRID + 0.5) * PIN_GRID).toFixed(4)),
  ];
}

const polygonCache: Record<number, [number, number][][]> = {};
function polygons(id: number): [number, number][][] {
  if (!polygonCache[id]) {
    const raw = outlines[id as keyof typeof outlines] ?? "";
    const rings: [number, number][][] = [];
    for (const part of raw.split(/[Mm]/)) {
      const nums = part.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < nums.length; i += 2)
        pts.push([nums[i], nums[i + 1]]);
      if (pts.length >= 3) rings.push(pts);
    }
    polygonCache[id] = rings;
  }
  return polygonCache[id];
}
function inside(x: number, y: number, pts: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi || Number.EPSILON) + xi
    )
      hit = !hit;
  }
  return hit;
}

// Resolve an SVG map point to a taluka: polygon containment first, otherwise
// the nearest town centre within the district box; null outside the district.
export function resolveTaluka(x: number, y: number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const [lat, lon] = unprojectPoint(x, y);
  if (!validPin(lat, lon)) return null;
  for (const tk of nandedTalukas) {
    if (polygons(tk.id).some((ring) => inside(x, y, ring))) return tk.zone;
  }
  const kx = Math.cos((lat * Math.PI) / 180);
  let best: (typeof nandedTalukas)[number] | null = null;
  let bestD = Infinity;
  for (const tk of nandedTalukas) {
    const d = (tk.lat - lat) ** 2 + ((tk.lon - lon) * kx) ** 2;
    if (d < bestD) {
      bestD = d;
      best = tk;
    }
  }
  // Fallback only when reasonably close to a known town (~80 km).
  return best && bestD <= 0.8 ? best.zone : null;
}
export function resolvePin(lat: number, lon: number): string | null {
  if (!validPin(lat, lon)) return null;
  const [x, y] = projectLatLon(lat, lon);
  return resolveTaluka(x, y);
}

export const mapCopy = {
  en: [
    "Satellite",
    "Streets",
    "Pins mark town centres",
    "Zoom in",
    "Zoom out",
    "Reset map",
    "Select a town to see local updates.",
    "Snow",
  ],
  mr: [
    "उपग्रह",
    "रस्ते",
    "पिन शहराचे केंद्र दर्शवतात",
    "मोठे करा",
    "लहान करा",
    "पूर्ण नकाशा",
    "बातम्यांसाठी शहर निवडा.",
    "हिमवर्षाव",
  ],
  hi: [
    "उपग्रह",
    "सड़कें",
    "पिन नगर केंद्र दिखाते हैं",
    "बड़ा करें",
    "छोटा करें",
    "पूरा नक्शा",
    "स्थानीय समाचार के लिए शहर चुनें।",
    "बर्फबारी",
  ],
};
export const pinPath =
  "M0 0C-4 -7 -19 -19 -19 -32A19 19 0 1 1 19 -32C19 -19 4 -7 0 0Z";
export function mapFrame(
  zone: string,
  zoom: number,
  center?: [number, number],
) {
  const town = nandedTalukas.find((t) => t.zone === zone);
  const size = 1000 / zoom;
  const start = (v = 500) => Math.max(0, Math.min(1000 - size, v - size / 2));
  const left = start(center?.[0] ?? town?.x),
    top = start(center?.[1] ?? town?.y);
  const viewBox = zoom === 1 ? MAP_VIEWBOX : [left, top, size, size].join(" ");
  // Avoid enormous icons, truncated labels and tab stops outside the zoomed area.
  const scale = zoom === 1 ? 1 : 1.35 / zoom;
  const markers = nandedTalukas.flatMap((tk) => {
    const { x, y } = tk;
    if (
      x < left + 24 * scale ||
      x > left + size - 24 * scale ||
      y < top + 57 * scale ||
      y > top + size - 5 * scale
    )
      return [];
    const margin = (tk.zone.length * 8 + 12) * scale;
    const ax = Math.max(left + margin, Math.min(left + size - margin, x));
    const ay = y + 36 * scale > top + size ? y - 68 * scale : y + 30 * scale;
    const label =
      zoom === 1 ? tk.label : [x + (ax - x) / scale, y + (ay - y) / scale];
    const transform = `translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`;
    return [{ ...tk, label, transform }];
  });
  return { viewBox, markers, frame: { left, top, size } };
}

export const initialPinFrame = { left: 0, top: 0, size: 1000 };
export function pinControls(
  frame: typeof initialPinFrame,
  lang: keyof typeof mapCopy,
  pin: [number, number] | null,
) {
  const { left, top, size } = frame;
  const center =
    pin &&
    pin[0] >= left &&
    pin[0] <= left + size &&
    pin[1] >= top &&
    pin[1] <= top + size
      ? pin
      : [left + size / 2, top + size / 2];
  const bound = (v: number, width: number) =>
    Math.min(1000 - width, Math.max(0, v));
  const move = (x: number, y: number, width = size) => ({
    left: bound(x, width),
    top: bound(y, width),
    size: width,
  });
  const copy = mapCopy[lang];
  const actions = [
    {
      icon: "−",
      label: copy[4],
      next: move(left - size / 2, top - size / 2, Math.min(1000, size * 2)),
    },
    {
      icon: "+",
      label: copy[3],
      next: move(
        center[0] - size / 4,
        center[1] - size / 4,
        Math.max(1000 / 512, size / 2),
      ),
    },
    { icon: "↺", label: copy[5], next: initialPinFrame },
  ];
  if (size < 1000) {
    const directions = {
      en: ["West", "North", "South", "East"],
      mr: ["पश्चिम", "उत्तर", "दक्षिण", "पूर्व"],
      hi: ["पश्चिम", "उत्तर", "दक्षिण", "पूर्व"],
    }[lang];
    const step = size / 3;
    actions.push(
      ...[
        [-step, 0],
        [0, -step],
        [0, step],
        [step, 0],
      ].map(([dx, dy], i) => ({
        icon: ["←", "↑", "↓", "→"][i],
        label: directions[i],
        next: move(left + dx, top + dy),
      })),
    );
  }
  return actions.filter((a) => a.icon !== "+" || size > 1000 / 512);
}

export type MapWindow = typeof initialPinFrame;
export const attribution = "© OpenStreetMap contributors · ODbL";

export function needsAreaPin(
  draft: { missing?: string[]; category?: string } | undefined,
  items: { zone: string; code: string }[] | undefined,
) {
  return (
    draft?.missing?.[0] === "zone" &&
    !!items?.some(
      (i) =>
        i.code === draft.category &&
        nandedTalukas.some((t) => t.zone === i.zone),
    )
  );
}
