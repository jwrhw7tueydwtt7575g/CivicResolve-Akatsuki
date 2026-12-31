import { useEffect, useId, useRef, type ReactNode } from "react";
import { Crosshair, Layers, Minus, Plus, RotateCcw } from "lucide-react";
import type { HeatZone } from "@civic/contracts";
import {
  attribution,
  mapCopy,
  intakeLabelSet,
  nandedTalukas,
} from "@civic/design";
import { project, projectPath } from "@civic/design/mapTiles";
import { useMap, clusterTone, type MapProps } from "@civic/design/useMap";
import { StreetLayer } from "./StreetLayer";
import { locate } from "./location";
declare const __MAP_TILES__: {
  url: string;
  attribution: string;
  maxZoom: number;
};

export function CivicMap(
  props: MapProps & {
    topBar?: ReactNode;
    bottomBar?: ReactNode;
    popover?: ReactNode;
    heat?: HeatZone[];
    hideMarkers?: boolean;
  },
) {
  const m = useMap(props, locate, __MAP_TILES__),
    { view, unit, px } = m;
  const gradPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const heatByZone = props.heat?.length
    ? new Map(props.heat.map((h) => [h.zone, h]))
    : undefined;
  const svg = useRef<SVGSVGElement>(null),
    drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const copy = mapCopy[props.lang],
    k = intakeLabelSet(props.lang);
  const heatFitted = useRef(false);
  const hasHeat = Boolean(props.heat?.length);
  useEffect(() => {
    if (hasHeat && !heatFitted.current) {
      heatFitted.current = true;
      m.move({ left: 0, top: 0, size: 1000 });
    }
  }, [hasHeat]);
  useEffect(() => {
    const el = svg.current!;
    const observer = new ResizeObserver(() =>
      m.resize(Math.max(1, Math.min(el.clientWidth, el.clientHeight))),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const selectedGroup = props.selected
    ? m.groups.find((g) => g.items.some((i) => i.id === props.selected))
    : undefined;
  return (
    <section className="civicMap">
      <svg
        ref={svg}
        viewBox={[view.left, view.top, view.size, view.size].join(" ")}
        aria-label={k.map}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          const start = drag.current;
          if (!start) return;
          drag.current = undefined;
          const dx = start.x - e.clientX,
            dy = start.y - e.clientY;
          if (Math.hypot(dx, dy) > 6 && !props.onPick) {
            m.move({
              ...m.frame,
              left: m.frame.left + dx * unit,
              top: m.frame.top + dy * unit,
            });
            return;
          }
          const r = e.currentTarget.getBoundingClientRect();
          m.tap(
            e.clientX - r.left - (r.width - px) / 2,
            e.clientY - r.top - (r.height - px) / 2,
          );
        }}
      >
        <svg
          x={view.left}
          y={view.top}
          width={view.size}
          height={view.size}
          viewBox={[view.left, view.top, view.size, view.size].join(" ")}
        >
          {m.tiles.map((t) => (
            <image
              key={t.url}
              x={t.x}
              y={t.y}
              width={t.size}
              height={t.size}
              href={t.url}
              onError={m.fallback}
            />
          ))}
          {heatByZone && (
            <defs>
              {props.heat!.map((h) => (
                <radialGradient
                  key={h.zone}
                  id={`${gradPrefix}-heat-${h.zone.replace(/[^a-zA-Z0-9_-]/g, "")}`}
                >
                  <stop
                    offset="0%"
                    stopColor={h.color}
                    stopOpacity={0.55 + 0.3 * h.intensity}
                  />
                  <stop
                    offset="55%"
                    stopColor={h.color}
                    stopOpacity={0.22 + 0.18 * h.intensity}
                  />
                  <stop offset="100%" stopColor={h.color} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
          )}
          {nandedTalukas.map((t) => {
            const hz = heatByZone?.get(t.zone);
            return (
              <path
                key={t.zone}
                d={m.satellite ? projectPath(t.path) : t.path}
                fill={hz ? hz.color : m.satellite ? "none" : "#f7f7f4"}
                fillOpacity={
                  hz
                    ? m.satellite
                      ? 0.18 + 0.36 * hz.intensity
                      : 0.28 + 0.52 * hz.intensity
                    : undefined
                }
                stroke={m.satellite ? "white" : "#cbd5d2"}
                strokeWidth={unit}
                style={hz && props.onOpen ? { cursor: "pointer" } : undefined}
                onClick={
                  hz && props.onOpen
                    ? (e) => {
                        e.stopPropagation();
                        props.onOpen?.(t.zone);
                      }
                    : undefined
                }
              >
                {hz && <title>{hz.label}</title>}
              </path>
            );
          })}
          {heatByZone &&
            props.heat!.map((h) => {
              const [cx, cy] = project({ lat: h.lat, lon: h.lon }, m.satellite);
              const r = 68 + 62 * h.intensity;
              return (
                <circle
                  key={`glow-${h.zone}`}
                  className="heatGlow"
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={`url(#${gradPrefix}-heat-${h.zone.replace(/[^a-zA-Z0-9_-]/g, "")})`}
                  style={{ pointerEvents: "none" }}
                />
              );
            })}
          {m.layer !== 1 && (
            <StreetLayer
              frame={m.streets}
              towns
              lang={props.lang}
              px={px}
              mercator={m.satellite}
            />
          )}
          {m.mine && (
            <>
              <circle
                cx={m.mx}
                cy={m.my}
                r={m.radius}
                fill="#106adc26"
                stroke="#12509d"
                strokeWidth={unit}
              />
              <circle
                cx={m.mx}
                cy={m.my}
                r={8 * unit}
                fill="#12509d"
                stroke="white"
                strokeWidth={2 * unit}
              />
            </>
          )}
        </svg>
      </svg>
      {props.topBar && <div className="mapTopBar">{props.topBar}</div>}
      {!props.hideMarkers &&
        m.groups.map(({ items, x, y }) => {
          const pin =
              items.find((i) => i.id === props.selected) ?? clusterTone(items),
            approx = Boolean(items[0].approximate),
            active = items.some((i) => i.id === props.selected);
          const overlapsExact =
            approx &&
            !active &&
            m.groups.some(
              (g) =>
                !g.items[0].approximate &&
                Math.hypot(g.x - x, g.y - y) / unit < 42,
            );
          const leftPx =
            (x - view.left) / unit - px / 2 + (overlapsExact ? 46 : 0);
          const topPx = (y - view.top) / unit - px / 2;
          return (
            <button
              type="button"
              key={pin.id}
              className={
                "mapPoint" +
                (approx ? " approx" : "") +
                (active ? " teardrop" : "")
              }
              aria-label={pin.label}
              title={
                items.length > 1 ? `${items.length} · ${pin.label}` : pin.label
              }
              aria-pressed={active}
              tabIndex={props.onOpen ? 0 : -1}
              disabled={!props.onOpen}
              style={{
                pointerEvents: props.onOpen ? "auto" : "none",
                zIndex: active ? 5 : approx ? 1 : 3,
                left: "calc(50% + " + leftPx + "px)",
                top: "calc(50% + " + topPx + "px)",
                background: pin.color,
                color: pin.ink ?? "#ffffff",
                boxShadow: active
                  ? `0 0 0 3px white, 0 0 0 7px #075db7, 0 8px 20px #0f172a45`
                  : `0 0 0 5px color-mix(in srgb, ${pin.color} 22%, transparent), 0 2px 6px #0f172a2e`,
              }}
              onClick={() => m.open(items)}
            >
              <span>{items.length > 1 ? items.length : pin.symbol}</span>
            </button>
          );
        })}
      {props.popover && selectedGroup && (
        <div
          className="pinPopover"
          role="region"
          aria-label={props.selected}
          style={{
            left: `clamp(12px, calc(50% + ${(selectedGroup.x - view.left) / unit - px / 2 + 28}px), calc(100% - 348px))`,
            top: `clamp(72px, calc(50% + ${(selectedGroup.y - view.top) / unit - px / 2 + 12}px), calc(100% - 290px))`,
          }}
        >
          {props.popover}
        </div>
      )}
      <div className="mapDock" aria-label={k.map}>
        {m.enabled && (
          <button
            type="button"
            aria-label={
              m.layer === 0 ? copy[0] : m.layer === 1 ? k.hybrid : copy[1]
            }
            title={m.layer === 0 ? copy[0] : m.layer === 1 ? k.hybrid : copy[1]}
            aria-pressed={m.layer > 0}
            onClick={() => m.change((m.layer + 1) % 3)}
          >
            <Layers />
          </button>
        )}
        <button
          type="button"
          aria-label={copy[3]}
          title={copy[3]}
          onClick={() => m.zoom(0.5)}
        >
          <Plus />
        </button>
        <button
          type="button"
          aria-label={copy[4]}
          title={copy[4]}
          onClick={() => m.zoom(2)}
        >
          <Minus />
        </button>
        <button
          type="button"
          aria-label={copy[5]}
          title={copy[5]}
          onClick={m.reset}
        >
          <RotateCcw />
        </button>
        <button
          type="button"
          aria-label={m.gps.error ? k.retry + " · " + k.useGps : k.useGps}
          title={m.gps.error ? k.retry : k.useGps}
          disabled={m.gps.busy}
          onClick={m.locateMe}
        >
          <Crosshair />
        </button>
      </div>
      <div className="mapFooter">
        {props.bottomBar}
        <small className="mapCredit">
          {m.gps.error || "▲ N"} ·{" "}
          <span
            style={{
              display: "inline-block",
              minWidth: Math.min(90, Math.max(40, px * 0.14)),
              textAlign: "center",
              borderBottom: "2px solid",
            }}
          >
            {m.scale}
          </span>{" "}
          {m.satellite && __MAP_TILES__.attribution
            ? __MAP_TILES__.attribution + " · "
            : ""}
          {attribution}
        </small>
      </div>
      {!!m.stack.length && (
        <div className="mapStack">
          <button onClick={() => m.show([])}>{k.dismiss}</button>
          {m.stack.map((p) => (
            <button key={p.id} onClick={() => m.open([p])}>
              {p.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
