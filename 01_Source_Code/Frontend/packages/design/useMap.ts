import { useState, useEffect, useRef } from "react";
import {
  intakeLabelSet,
  validPin,
  resolvePin,
  type Locale,
  type MapWindow,
} from "./index";
import {
  type Marker,
  type Point,
  type GeoTag,
  project,
  unproject,
  focusMap,
  reportFrame,
  clusters,
  tileGrid,
  distanceM,
} from "./mapTiles.ts";
import { tileOrigin } from "./tileOrigin.mjs";
type Streets = typeof import("./streetMap.ts");
export function useStreets() {
  const [streets, set] = useState<Streets>();
  useEffect(() => {
    let live = true;
    import("@civic/design/streetMap")
      .then((m) => {
        if (live) set(m);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return streets;
}
export type Locate = (
  high: boolean,
) => Promise<{ latitude: number; longitude: number; accuracy: number | null }>;
export function useCurrentLocation(lang: Locale, locate: Locate) {
  const k = intakeLabelSet(lang);
  const [error, set] = useState(""),
    [busy, wait] = useState(false);
  async function gps(accept: (p: GeoTag, zone: string) => void) {
    wait(true);
    set("");
    try {
      const coords = await locate(true).catch((err) => {
        if (err?.code === 1) throw err;
        return locate(false);
      });
      const { latitude: lat, longitude: lon, accuracy } = coords;
      const zone = validPin(lat, lon) && resolvePin(lat, lon);
      if (!zone) {
        set(k.outsideDistrict);
        return;
      }
      accept(
        {
          lat,
          lon,
          accuracy_m: accuracy,
          location_source: "gps",
          captured_at: new Date().toISOString(),
        },
        zone,
      );
    } catch (err) {
      const code = (err as { code?: number })?.code;
      set(
        code === 1 ? k.gpsDenied : code === 3 ? k.gpsTimeout : k.gpsUnavailable,
      );
    } finally {
      wait(false);
    }
  }
  return { gps, busy, error };
}
export type MapProps = {
  lang: Locale;
  online: boolean;
  markers?: Marker[];
  selected?: string;
  selectionRevision?: number;
  selectedZone?: string;
  onOpen?: (id: string) => void;
  spot?: Point;
  area?: Point;
  onPick?: (p: GeoTag) => void;
};
export function useMap(
  {
    lang,
    online,
    markers = [],
    selected,
    selectionRevision,
    selectedZone,
    onOpen,
    spot,
    area,
    onPick,
  }: MapProps,
  locate: Locate,
  config: { url: string; attribution: string; maxZoom: number },
) {
  const [px, resize] = useState(360),
    [layer, setLayer] = useState(0),
    [failed, fail] = useState(false);
  const [frame, updateFrame] = useState<MapWindow>(() =>
    spot
      ? focusMap(...project(spot, false), 7.8125)
      : area
        ? focusMap(...project(area, false), 62.5)
        : reportFrame(markers),
  );
  const [pinError, warn] = useState("");
  const [mine, setMine] = useState<GeoTag>(),
    [stack, show] = useState<Marker[]>([]);
  const gps = useCurrentLocation(lang, locate);
  const enabled = online && !!config.attribution && !!tileOrigin(config.url);
  const satellite = enabled && layer > 0 && !failed;
  const animation = useRef<number | undefined>(undefined);
  function stop() {
    if (animation.current !== undefined)
      cancelAnimationFrame(animation.current);
    animation.current = undefined;
  }
  function move(f: MapWindow) {
    stop();
    draw(f);
  }
  function draw(f: MapWindow) {
    const bound = (n: number) => Math.max(0, Math.min(1000 - f.size, n));
    updateFrame({ ...f, left: bound(f.left), top: bound(f.top) });
  }
  const { left, top, size } = frame;
  const center = unproject(left + size / 2, top + size / 2, false);
  const view = satellite ? focusMap(...project(center, true), size) : frame;
  const unit = size / px;
  function zoom(factor: number, x = left + size / 2, y = top + size / 2) {
    move(focusMap(x, y, Math.max(1000 / 512, Math.min(1000, size * factor))));
  }
  const pin = markers.find((p) => p.id === selected);
  const target = pin ?? nandedTalukas.find((t) => t.zone === selectedZone);
  const lat = target?.lat,
    lon = target?.lon;
  const span = pin ? (pin.approximate ? 15.625 : 3.90625) : 125;
  // Only a selection or a changed location should override manual navigation.
  useEffect(() => {
    if (!selected || lat == null || lon == null) return;
    show([]);
    const [x, y] = project({ lat, lon }, false);
    if (selectedZone == null) {
      move(focusMap(x, y, Math.min(size, 15.625)));
      return;
    }
    const end = focusMap(x, y, span);
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      move(end);
      return;
    }
    let start: number | undefined;
    function tick(time: number) {
      start ??= time;
      const t = Math.min(1, (time - start) / 490);
      const progress = t * t * (3 - 2 * t);
      const mix = (a: number, b: number) => a + (b - a) * progress;
      if (t === 1) return move(end);
      draw({
        left: mix(left, end.left),
        top: mix(top, end.top),
        size: mix(size, span),
      });
      animation.current = requestAnimationFrame(tick);
    }
    animation.current = requestAnimationFrame(tick);
    return stop;
  }, [selected, selectionRevision, selectedZone, lat, lon, span]);
  function tap(x: number, y: number) {
    const p = unproject(view.left + x * unit, view.top + y * unit, satellite);
    const group = groups.find(
      (g) =>
        Math.hypot(g.x - view.left - x * unit, g.y - view.top - y * unit) <
        22 * unit,
    );
    if (group && onOpen) {
      open(group.items);
      return;
    }
    if (onPick && !validPin(p.lat, p.lon)) {
      warn(intakeLabelSet(lang).outsideDistrict);
      return;
    }
    warn("");
    if (onPick) {
      const tag = {
        ...p,
        location_source: "pin" as const,
        captured_at: new Date().toISOString(),
      };
      setMine(tag);
      onPick(tag);
    } else if (!onPick) zoom(0.5, ...project(p, false));
  }
  function open(items: Marker[]) {
    if (items.length === 1) {
      show([]);
      onOpen?.(items[0].id);
    } else if (
      size <= 1000 / 512 ||
      items.every((p) => p.lat === items[0].lat && p.lon === items[0].lon)
    )
      show(items);
    else zoom(0.25, ...project(items[0], false));
  }
  function locateMe() {
    warn("");
    void gps.gps((p) => {
      setMine(p);
      move(focusMap(...project(p, false), 3.90625));
      onPick?.(p);
    });
  }
  // Anchor overlapping clusters at the selected case, independent of queue order.
  const groups = clusters(
    pin ? [pin, ...markers.filter((p) => p !== pin)] : markers,
    view,
    px,
    satellite,
  );
  const meters = distanceM(
    center,
    unproject(view.left + size * 0.7, view.top + size / 2, satellite),
  );
  const scale =
    meters > 1000
      ? (meters / 1000).toFixed(1) + (lang === "en" ? " km" : " किमी")
      : Math.round(meters) + (lang === "en" ? " m" : " मी");
  const [mx, my] = mine ? project(mine, satellite) : [0, 0];
  const pad =
    Math.max(
      (Math.abs(unproject(view.left, view.top, true).lat - center.lat) * 1000) /
        1.74,
      size / 2,
    ) +
    size * 0.02;
  return {
    px,
    resize,
    frame,
    streets: satellite
      ? focusMap(left + size / 2, top + size / 2, 2 * pad)
      : frame,
    view,
    unit,
    layer: satellite ? layer : 0,
    enabled,
    satellite,
    change: (n: number) => {
      fail(false);
      setLayer(n);
    },
    fallback: () => {
      fail(true);
      setLayer(0);
    },
    tiles: satellite ? tileGrid(view, px, config.url, config.maxZoom) : [],
    zoom,
    reset: () => {
      move({ left: 0, top: 0, size: 1000 });
      show([]);
    },
    groups,
    tap,
    open,
    locateMe,
    stack,
    show,
    gps: { ...gps, error: pinError || gps.error },
    scale,
    mine,
    mx,
    my,
    radius: meters > 0 ? ((mine?.accuracy_m ?? 0) * size * 0.2) / meters : 0,
    move,
  };
}

import {
  categoryText,
  urgencyText,
  statusLabel,
  zoneText,
  journey,
  nandedTalukas,
} from "./index";
import type { Ticket, Proof } from "@civic/contracts";
export function coordinates(r: Ticket) {
  const p = r.location;
  return p?.lat != null && p.lon != null
    ? { lat: p.lat, lon: p.lon }
    : undefined;
}
function pinTone(r: Ticket, late: boolean) {
  // Reference-inspired severity rings: red = overdue, orange = high urgency,
  // yellow = normal/pending, green = low/resolved, slate = closed.
  if (r.state === "CLOSED")
    return { color: "#64748b", ink: "#ffffff", symbol: "✓", priority: 0 };
  if (r.state === "RESOLVED")
    return { color: "#15803d", ink: "#ffffff", symbol: "?", priority: 1 };
  if (late)
    return { color: "#dc2626", ink: "#ffffff", symbol: "!", priority: 4 };
  if (r.urgency === "high")
    return { color: "#ea580c", ink: "#ffffff", symbol: "!", priority: 3 };
  if (r.urgency === "low")
    return {
      color: "#15803d",
      ink: "#ffffff",
      symbol: r.state === "IN_PROGRESS" ? "→" : "•",
      priority: 1,
    };
  return {
    color: "#eab308",
    ink: "#1b1f23",
    symbol: r.state === "IN_PROGRESS" ? "→" : "•",
    priority: 2,
  };
}
export function clusterTone(items: Marker[]) {
  return items.reduce((best, cur) =>
    (cur.priority ?? 0) > (best.priority ?? 0) ? cur : best,
  );
}
export function caseMarkers(rows: Ticket[], lang: Locale): Marker[] {
  return rows.flatMap((r) => {
    const p = coordinates(r);
    if (!p || r.hidden) return [];
    const approximate = r.location?.precision === "snapped";
    const late =
      !["RESOLVED", "CLOSED"].includes(r.state) &&
      Date.parse(r.deadline) < Date.now();
    const tone = pinTone(r, late);
    return [
      {
        ...p,
        id: r.ref,
        approximate,
        label: [
          r.ref,
          categoryText(r.category, lang),
          urgencyText(r.urgency ?? "unknown", lang),
          statusLabel(r.state, lang),
          late ? journey(lang, "overdue") : null,
          approximate ? journey(lang, "approximate") : null,
          r.location?.locality ?? zoneText(r.zone, lang),
        ]
          .filter(Boolean)
          .join(" · "),
        ...tone,
      },
    ];
  });
}
export function areaMarkers(rows: Ticket[], lang: Locale) {
  const pins = caseMarkers(
    rows.filter((r) => !r.restricted),
    lang,
  );
  // Never count a town as a report in a cluster.
  return pins.length
    ? pins
    : nandedTalukas.map((t) => ({
        id: t.zone,
        lat: t.lat,
        lon: t.lon,
        label: t.names[lang],
        color: "#006258",
        symbol: "•",
      }));
}
export function tagLabel(
  tag: NonNullable<Proof["geotag"]> | GeoTag,
  lang: Locale,
  spot?: Point,
  threshold = 250,
) {
  const k = intakeLabelSet(lang);
  const d =
    "distance_to_case_m" in tag
      ? tag.distance_to_case_m
      : spot
        ? distanceM(spot, tag)
        : null;
  return [
    tag.location_source && k[tag.location_source],
    tag.captured_at && new Date(tag.captured_at).toLocaleString(lang),
    tag.accuracy_m != null ? "±" + Math.round(tag.accuracy_m) + " m" : null,
    d != null ? Math.round(d) + " " + k.fromSpot : null,
    (
      "geotag_mismatch" in tag
        ? tag.geotag_mismatch
        : d != null && d > threshold
    )
      ? "⚠ " + k.checkSpot
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
