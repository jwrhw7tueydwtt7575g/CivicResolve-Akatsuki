import { DraftImpact } from "./Signals";
import { Additional } from "./Policy";
import { CivicMap } from "./CivicMap";
import { Drawer } from "./OfficerMap";
import { StreetLayer } from "./StreetLayer";
import { focusMap } from "@civic/design/mapTiles";
import { useStreets, useCurrentLocation } from "@civic/design/useMap";
import { locate } from "./location";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  draftChecks,
  words,
  signalLabels,
  questions,
  fields,
  useCandidates,
  type Client,
  type Draft,
  type MatchCandidate,
  useNews,
  safeArticle,
} from "@civic/contracts";
import {
  changedSlots,
  attribution,
  mapCopy,
  draftCompletion,
  intakeLabelSet,
  journey as j,
  initialPinFrame,
  pinControls,
  needsAreaPin,
  projectLatLon,
  resolvePin,
  resolveTaluka,
  unprojectPoint,
  validPin,
  type Locale,
} from "@civic/design";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  FileCheck2,
  LocateFixed,
  MapPinned,
  Newspaper,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  labels,
  statusLabel,
  advisoryState,
  categoryText,
  urgencyText,
  urgencyNote,
  zoneText,
  nandedTalukas,
  pinPath,
} from "@civic/design";

type Props = {
  c: Client;
  t: string[];
  lang: Locale;
  onCollapse: () => void;
};

type Picked = {
  lat: number | null;
  lon: number | null;
  zone: string;
  precision: "pin" | "taluka" | "gps" | null;
};

function PinPicker({
  c,
  lang,
  value,
  onPick,
  inline = false,
}: {
  c: Client;
  lang: Locale;
  value: Picked;
  inline?: boolean;
  onPick: (p: Picked) => void;
}) {
  const k = intakeLabelSet(lang);
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const [error, setError] = useState("");
  const [satellite, setSatellite] = useState(false);
  const [frame, setFrame] = useState(() =>
    value.lat != null && value.lon != null
      ? focusMap(...projectLatLon(value.lat, value.lon))
      : initialPinFrame,
  );
  const town = nandedTalukas.find((t) => t.zone === value.zone);
  // Frame a zone without fabricating a pin. Do not recenter during manual dragging.
  useEffect(() => {
    if (value.lat != null && value.lon != null) {
      if (value.precision === "gps")
        setFrame(focusMap(...projectLatLon(value.lat, value.lon), 7.8125));
    } else setFrame(town ? focusMap(town.x, town.y, 31.25) : initialPinFrame);
  }, [town, value.lat, value.lon, value.precision]);
  const [expanded, expand] = useState(false);
  const point =
    value.lat != null && value.lon != null
      ? { lat: value.lat, lon: value.lon }
      : undefined;
  const large = expanded && (
    <CivicMap
      lang={lang}
      online={c.online}
      spot={point}
      area={town}
      markers={
        point
          ? [
              {
                ...point,
                id: "draft",
                symbol: "•",
                label: k.draftPin,
                color: "#a11f27",
              },
            ]
          : []
      }
      onPick={(tag) => {
        const zone = resolvePin(tag.lat, tag.lon);
        if (!zone) return;
        measure(tag.accuracy_m);
        setFrame(focusMap(...projectLatLon(tag.lat, tag.lon), 3.90625));
        onPick({
          lat: tag.lat,
          lon: tag.lon,
          zone,
          precision: tag.location_source === "gps" ? "gps" : "pin",
        });
      }}
    />
  );
  const [query, setQuery] = useState("");
  const streets = useStreets();
  const matches = streets?.placeSearch(query, lang) ?? [];
  const device = useCurrentLocation(lang, locate);
  const [accuracy, measure] = useState<number | null>();
  const [inspected, setInspected] = useState("");
  const hasPin = value.lat != null && value.lon != null;
  const own =
    hasPin && value.lat != null && value.lon != null
      ? projectLatLon(value.lat, value.lon)
      : null;
  const clusters =
    !inline && c.region && c.region.zone === value.zone
      ? (c.region.pins ?? [])
      : [];
  useEffect(() => {
    setInspected("");
    if (!inline && value.zone && c.online) void c.loadRegion(value.zone);
  }, [value.zone, c.online]);

  function pick(e: React.PointerEvent<SVGElement>) {
    const el = svg.current;
    if (!el) return;
    const ctm = el.getScreenCTM();
    if (!ctm) return;
    const point = el.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    const p = point.matrixTransform(ctm.inverse());
    selectPoint(p.x, p.y);
  }
  function selectPoint(x: number, y: number) {
    const zone = resolveTaluka(x, y);
    if (!zone) {
      setError(k.outsideDistrict);
      return;
    }
    const [lat, lon] = unprojectPoint(x, y);
    if (!validPin(lat, lon)) {
      setError(k.outsideDistrict);
      return;
    }
    setError("");
    onPick({
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      zone,
      precision: "pin",
    });
  }
  function gps() {
    setError("");
    void device.gps(({ lat, lon, accuracy_m }, zone) => {
      measure(accuracy_m);
      setFrame(focusMap(...projectLatLon(lat, lon), 3.90625));
      onPick({ lat, lon, zone, precision: "gps" });
    });
  }
  const advisories =
    !inline && c.region && c.region.zone === value.zone
      ? c.region.advisories.filter(
          (a) => !["RESOLVED", "CANCELLED"].includes(a.status),
        )
      : [];
  const advisoryTown = nandedTalukas.find((tk) => tk.zone === value.zone);
  return (
    <section className="pinSection">
      <div className="row pinHead">
        <h4>
          <MapPinned />
          {k.pinTitle}
          {device.error && <small>{device.error}</small>}
          {value.precision === "gps" &&
            accuracy != null &&
            " ±" + Math.round(accuracy) + " m"}
        </h4>
        <div className="grow" />
        <button type="button" onClick={gps} aria-label={k.useGps}>
          <LocateFixed />
          <span className="mediaLabel">{k.useGps}</span>
        </button>
      </div>
      <p className="small muted">{k.pinHint}</p>
      <input
        type="search"
        placeholder={k.placeSearch}
        aria-label={k.placeSearch}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && (
        <div className="pinResults">
          {matches.map(({ x, y, label, rank }) => (
            <button
              type="button"
              key={label + x + y}
              onClick={() => {
                selectPoint(x, y);
                setFrame(focusMap(x, y, rank ? 7.8125 : 31.25));
                setQuery("");
              }}
            >
              {label} · {zoneText(resolveTaluka(x, y) ?? "", lang)}
            </button>
          ))}
          {!matches.length && <small>{k.noPlace}</small>}
        </div>
      )}
      <div className="pinMapWrap">
        <svg
          ref={svg}
          viewBox={[frame.left, frame.top, frame.size, frame.size].join(" ")}
          className={"pinMap" + (satellite ? " satellite" : "")}
          role="img"
          aria-label={k.pinTitle}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragging.current = true;
            pick(e);
          }}
          onPointerMove={(e) => {
            if (dragging.current) pick(e);
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onLostPointerCapture={() => {
            dragging.current = false;
          }}
        >
          {satellite && (
            <image
              href={
                new URL("../../../packages/design/nanded.jpg", import.meta.url)
                  .href
              }
              width="1000"
              height="1000"
            />
          )}
          {nandedTalukas.map((tk) => (
            <path
              key={tk.zone}
              d={tk.path}
              style={{ strokeWidth: frame.size / 520 }}
              className={"boundary" + (value.zone === tk.zone ? " chosen" : "")}
            />
          ))}
          {!satellite && (
            <StreetLayer
              frame={frame}
              lang={lang}
              towns
              px={inline ? 385 : 335}
            />
          )}
          {clusters.map((p) => {
            const [x, y] = projectLatLon(p.lat, p.lon);
            return (
              <g
                key={p.category + p.lat + p.lon}
                transform={`translate(${x} ${y}) scale(${frame.size / 1000}) translate(${-x} ${-y})`}
                className="clusterPin"
                role="button"
                tabIndex={0}
                aria-label={p.label + " " + p.count}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() =>
                  setInspected(
                    p.label +
                      " · " +
                      p.count +
                      " · " +
                      statusLabel(p.status_summary, lang),
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setInspected(
                      p.label +
                        " · " +
                        p.count +
                        " · " +
                        statusLabel(p.status_summary, lang),
                    );
                  }
                }}
              >
                <circle cx={x} cy={y} r={len(p.count) * 7 + 16} />
                <text x={x} y={y + 5} textAnchor="middle">
                  {p.count}
                </text>
              </g>
            );
          })}
          {advisories.length > 0 && advisoryTown && (
            <g
              className="newsPin"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() =>
                setInspected(advisories.map((a) => a.title).join(" · "))
              }
              transform={`translate(${advisoryTown.x} ${advisoryTown.y + (52 * frame.size) / 1000}) scale(${frame.size / 1000})`}
            >
              <rect x="-30" y="-14" width="60" height="24" rx="12" />
              <text y="4" textAnchor="middle">
                {advisories.length}
              </text>
            </g>
          )}
          {own && accuracy && value.precision === "gps" ? (
            <circle
              cx={own[0]}
              cy={own[1]}
              r={accuracy / 194}
              stroke="#005951"
              strokeWidth={frame.size / 360}
              fill="#00887833"
            />
          ) : null}
          {own && (
            <g
              className="ownPin"
              transform={`translate(${own[0]} ${own[1]}) scale(${frame.size / 1000})`}
              pointerEvents="none"
            >
              <path d={pinPath} />
              <title>{k.draftPin}</title>
            </g>
          )}
        </svg>
        <button
          type="button"
          className="layerToggle"
          aria-pressed={satellite}
          onClick={() => setSatellite(!satellite)}
        >
          {satellite ? k.mapRoads : mapCopy[lang][0]}
        </button>
      </div>
      <button onClick={() => expand(true)}>{k.openMap}</button>
      {expanded && (
        <Drawer lang={lang} title={k.pinTitle} close={() => expand(false)}>
          {large}
          <button className="primary" onClick={() => expand(false)}>
            {k.usePin} · {zoneText(value.zone, lang)}
          </button>
        </Drawer>
      )}
      <small className="mapCredit">
        {satellite ? "NASA Terra MODIS · 2025-01-20" : attribution}
      </small>
      <div className="row wrap">
        {pinControls(frame, lang, own).map(({ icon, label, next }) => (
          <button
            type="button"
            key={icon}
            aria-label={label}
            title={label}
            onClick={() => setFrame(next)}
          >
            {icon}
          </button>
        ))}
      </div>
      {inspected && <p role="status">{inspected}</p>}
      <div className="row pinStatus">
        <small>
          {hasPin ? (
            <>
              <Check /> {k.pinSelected} · {zoneText(value.zone, lang)} ·{" "}
              {value.lat!.toFixed(4)}° N {value.lon!.toFixed(4)}° E
            </>
          ) : (
            k.noPin
          )}
        </small>
        {hasPin && (
          <button
            type="button"
            className="linkBtn"
            onClick={() =>
              onPick({
                lat: null,
                lon: null,
                zone: value.zone,
                precision: "taluka",
              })
            }
          >
            {k.clearPin}
          </button>
        )}
      </div>
      {error && (
        <p className="small late" role="alert">
          <TriangleAlert /> {error}
        </p>
      )}
      {!inline && (
        <small className="muted">
          {k.publicClusters}:{" "}
          {clusters.length
            ? clusters.map((p) => `${p.label} (${p.count})`).join(" · ")
            : "—"}
        </small>
      )}
    </section>
  );
}
function len(n: number) {
  return String(n).length;
}

export function NewsStrip({
  onDismiss,
  c,
  lang,
  zone,
  category,
}: {
  c: Client;
  lang: Locale;
  zone?: string;
  category?: string;
  onDismiss?: () => void;
}) {
  const k = intakeLabelSet(lang);
  const t = labels[lang],
    feed = useNews(c, zone, lang, category);
  const [full, expand] = useState(false);
  if (!zone) return null;
  const filters: Record<string, string> = {
    all: t[54],
    advisory: k.officerVerified,
    local_news: k.localNews,
    ...(category ? { category: categoryText(category, lang) } : {}),
  };
  const vote = async (id: string, active: boolean) => {
    await c.voteAdvisory(zone, id, active ? "STILL_ACTIVE" : "FIXED_CONFIRMED");
    feed.refresh();
  };
  const content = (
    <section className="newsStrip">
      <div className="row wrap">
        <span className="badge">{zoneText(zone, lang)}</span>
        <button onClick={feed.refresh}>{k.refresh}</button>
      </div>
      <div className="segment queueFilters">
        {Object.entries(filters).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={feed.filter === id}
            onClick={() => feed.choose(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {feed.loading ? (
        <div className="newsSkeleton" role="status">
          {k.loadingNews}
        </div>
      ) : feed.failed ? (
        <p role="alert">
          {k.newsError}
          <button onClick={feed.refresh}>{k.retry}</button>
        </p>
      ) : !feed.items.length && !feed.more ? (
        <p>{k.noNews}</p>
      ) : null}
      {feed.items.map((item) => {
        const link = safeArticle(item.source_url),
          verified = item.source_kind === "advisory";
        const meta = [
          verified ? "✓ " + k.officerVerified : k.localNews,
          verified ? advisoryState(lang, item.status) : item.source_name,
          item.estimated_completion_at &&
            new Date(item.estimated_completion_at).toLocaleString(lang),
          item.synthetic && k.syntheticDemo,
          item.published_at &&
            new Date(item.published_at).toLocaleDateString(lang),
        ]
          .filter(Boolean)
          .join(" · ");
        const counts = [
          t[40] + " · " + (item.confirm_active_count ?? 0),
          t[41] + " · " + (item.confirm_fixed_count ?? 0),
        ];

        return (
          <article
            className={"newsItem " + (verified ? "verified" : "")}
            key={item.source_kind + item.id}
          >
            <small>
              {verified && <ShieldCheck />}
              {meta}
            </small>
            <strong>{item.title}</strong>
            <p>{item.summary}</p>
            {link && (
              <a href={link.href} target="_blank" rel="noopener noreferrer">
                {link.hostname} ↗
              </a>
            )}
            {verified && (
              <div className="row wrap">
                {counts.map((label, i) =>
                  c.auth?.role === "citizen" ? (
                    <button
                      key={i}
                      disabled={c.busy}
                      onClick={() => vote(item.id, !i)}
                    >
                      {label}
                    </button>
                  ) : (
                    <small key={i}>{label}</small>
                  ),
                )}
              </div>
            )}
          </article>
        );
      })}
      {feed.more && !feed.loading && !feed.failed && (
        <button onClick={feed.next}>{k.viewAll} +</button>
      )}
    </section>
  );
  if (onDismiss)
    return (
      <Drawer lang={lang} title={k.relatedNews} close={onDismiss}>
        {content}
      </Drawer>
    );
  return (
    <div className="newsPreview">
      <button onClick={() => expand(true)}>
        <Newspaper />
        {k.relatedNews} · {k.viewAll}
      </button>
      {feed.failed ? (
        <button onClick={feed.refresh}>
          {k.newsError} · {k.retry}
        </button>
      ) : (
        <small>
          {feed.loading ? k.loadingNews : feed.items[0]?.title || k.noNews}
        </small>
      )}
      {full && (
        <Drawer lang={lang} title={k.relatedNews} close={() => expand(false)}>
          {content}
        </Drawer>
      )}
    </div>
  );
}
function AppendPanel({
  c,
  t,
  lang,
  draft,
  onMergeDraft,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  draft: Draft;
  onMergeDraft: (description: string) => void;
}) {
  const k = intakeLabelSet(lang);
  const h = c.current!;
  const enabled = !c.isLocal && !c.ticket && !!h.version;
  const candidates = useCandidates(c, enabled);
  const [dismissed, setDismissed] = useState("");
  const [choice, setChoice] = useState<MatchCandidate | null>(null);
  const [observation, setObservation] = useState("");
  const key = h.chat + ":" + h.version;
  useEffect(() => {
    setChoice(null);
    setObservation("");
  }, [h.chat]);
  const visible = candidates.filter((m) => key !== dismissed);
  if (!visible.length) return null;
  const selected =
    choice && visible.find((m) => m.id === choice.id && m.kind === choice.kind);
  const cleanObs = observation.trim();
  const kindLabel = (m: MatchCandidate) =>
    m.kind === "own_case"
      ? k.yourCase
      : m.kind === "case"
        ? k.nearbyCase
        : m.kind === "advisory"
          ? k.advisory
          : k.article;
  async function appendOwnCase(m: MatchCandidate) {
    if (!m.ref || cleanObs.length < 2) return;
    if (await c.appendOwn(m.ref, cleanObs)) {
      setObservation("");
      setChoice(null);
    }
  }
  async function appendPublic(m: MatchCandidate) {
    if (cleanObs.length < 2 || m.kind === "article") return;
    if (await c.appendPublic(m, cleanObs)) {
      setObservation("");
      setChoice(null);
    }
  }
  return (
    <section className="appendPanel" aria-label={k.similarFound}>
      <h4>
        <Sparkles />
        {k.similarFound}
      </h4>
      <p className="small muted">{k.similarHint}</p>
      <div className="appendList">
        {visible.map((m) => (
          <button
            type="button"
            key={m.kind + m.id}
            className={
              "appendCandidate" +
              (selected?.id === m.id && selected?.kind === m.kind
                ? " selected"
                : "")
            }
            onClick={() => {
              setChoice(m);
              setObservation(
                m.kind === "article"
                  ? m.summary.slice(0, 1000)
                  : (draft.description ?? "").slice(0, 1000),
              );
            }}
            aria-pressed={selected?.id === m.id && selected?.kind === m.kind}
          >
            <span className="row wrap">
              <span className="badge">{kindLabel(m)}</span>
              <small className="muted">
                {Math.round(m.similarity * 100)}% · {m.zone}
                {m.category ? " · " + categoryText(m.category, lang) : ""}
              </small>
            </span>
            <span>{m.summary}</span>
            <small className="muted">{m.reason}</small>
          </button>
        ))}
      </div>
      {selected && (
        <div className="appendBox">
          <label>
            {k.appendPlaceholder}
            <textarea
              maxLength={1000}
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              placeholder={k.appendPlaceholder}
              aria-label={k.appendPlaceholder}
            />
          </label>
          <small>{observation.length}/1000</small>
          {cleanObs.length >= 2 && (
            <div className="appendPreview" aria-live="polite">
              <b>
                {k.appendPreview} · {kindLabel(selected)}
              </b>
              <p>{selected.summary}</p>
              <p>+ {cleanObs}</p>
              <details>
                <summary>{k.draftTitle}</summary>
                {draft.description}
              </details>
            </div>
          )}
          <div className="row wrap appendActions">
            {selected.kind === "own_case" && selected.ref && (
              <button
                type="button"
                className="primary"
                disabled={cleanObs.length < 2 || c.busy}
                onClick={() => appendOwnCase(selected)}
              >
                {k.appendToOwn}
              </button>
            )}
            {(selected.kind === "case" || selected.kind === "advisory") && (
              <button
                type="button"
                className="primary"
                disabled={cleanObs.length < 2 || c.busy}
                onClick={() => appendPublic(selected)}
              >
                {k.appendToReport}
              </button>
            )}
            <button
              type="button"
              disabled={
                cleanObs.length < 2 ||
                cleanObs === draft.description?.trim() ||
                (draft.description?.length ?? 0) + 1 + cleanObs.length > 2000
              }
              onClick={() => {
                onMergeDraft(
                  (draft.description ? draft.description + "\n" : "") +
                    cleanObs,
                );
                setObservation("");
              }}
            >
              {k.addToDraft}
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        className="secondary keepSeparate"
        onClick={() => {
          setDismissed(key);
          setChoice(null);
        }}
      >
        {k.keepSeparate}
      </button>
      <small className="muted">
        {t[3]} · {t[2]}
      </small>
    </section>
  );
}

export function IntakeSidebar(props: Props) {
  const title = intakeLabelSet(props.lang).resizeDraft;
  const [width, setWidth] = useState(444);
  const origin = useRef<{ x: number; width: number } | null>(null);
  const clamp = (n: number) => Math.min(720, Math.max(320, Math.round(n)));
  return (
    <div className="intakePane" style={{ width }}>
      <div
        className="intakeResize"
        role="separator"
        tabIndex={0}
        aria-label={title}
        title={title}
        aria-orientation="vertical"
        aria-valuemin={320}
        aria-valuemax={720}
        aria-valuenow={width}
        onDoubleClick={() => setWidth(444)}
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
            return;
          e.preventDefault();
          const actual = e.currentTarget.parentElement?.offsetWidth ?? width;
          setWidth(
            e.key === "Home"
              ? 320
              : e.key === "End"
                ? 720
                : clamp(actual + (e.key === "ArrowLeft" ? 24 : -24)),
          );
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          origin.current = {
            x: e.clientX,
            width: e.currentTarget.parentElement?.offsetWidth ?? width,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (origin.current && e.currentTarget.hasPointerCapture(e.pointerId))
            setWidth(
              clamp(origin.current.width + origin.current.x - e.clientX),
            );
        }}
        onLostPointerCapture={() => {
          origin.current = null;
        }}
      />
      <DraftContents {...props} />
    </div>
  );
}
export function DraftContents({ c, t, lang, onCollapse }: Props) {
  const k = intakeLabelSet(lang);
  const h = c.current!;
  const checks = draftChecks(h.draft, lang);
  const remote = useMemo(() => fields(h.draft), [h.draft]);
  const [d, setD] = useState<Draft>(remote);
  const policyFields = Object.keys(questions(c, d));
  const touchedRef = useRef<Record<string, boolean>>({});
  const focused = useRef("");
  const prevRemote = useRef(remote);
  const prevChat = useRef(h.chat);
  const [flashing, setFlashing] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const items = c.catalog?.items ?? [];
  const pending = c.pending.find((p) => p.op.local === h.chat);
  const vision = c.vision && c.vision.chat === h.chat ? c.vision : null;
  const evidenceCount = c.events.filter(
    (e) => e.chat === h.chat && e.kind === "evidence",
  ).length;
  const unresolved =
    h.draft.photo_unresolved && d.category === (h.draft.category || "");
  const progress = draftCompletion(d);

  useEffect(() => {
    if (prevChat.current === h.chat) return;
    prevChat.current = h.chat;
    prevRemote.current = remote;
    touchedRef.current = {};
    focused.current = "";
    setFlashing({});
    setSearch("");
    setD(remote);
  }, [h.chat, remote]);

  useEffect(() => {
    if (prevChat.current !== h.chat) return;
    const changed = changedSlots(prevRemote.current, remote);
    prevRemote.current = remote;
    if (!Object.keys(changed).length) return;
    setFlashing(changed);
    const clear = setTimeout(() => setFlashing({}), 2800);
    setD((prev) => {
      const next = { ...prev };
      for (const [key, flag] of Object.entries(changed)) {
        if (!flag || touchedRef.current[key] || focused.current === key)
          continue;
        (next as Record<string, unknown>)[key] = (
          remote as Record<string, unknown>
        )[key];
      }
      return next;
    });
    return () => clearTimeout(clear);
  }, [h.version, remote, h.chat]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    touchedRef.current[key as string] = true;
    setD((prev) => ({
      ...prev,
      [key]: value,
      ...(["category", "description", "zone"].includes(key) &&
      prev[key] !== value
        ? { selected_services: undefined }
        : {}),
      ...(key === "category" && prev.category !== value
        ? { answers: undefined }
        : {}),
    }));
  }
  function pickPin(p: Picked) {
    touchedRef.current.zone = true;
    touchedRef.current.locality = true;
    if (p.lat == null || p.lon == null) {
      update("lat", null);
      update("lon", null);
      update("location_precision", "taluka");
      return;
    }
    update("lat", p.lat);
    update("lon", p.lon);
    update("zone", p.zone);
    update("location_precision", p.precision ?? "pin");
  }
  const valid =
    (!d.assisted || d.assisted.consent) &&
    d.description.trim().length >= 2 &&
    items.some((i) => i.code === d.category && i.zone === d.zone) &&
    !!d.affected &&
    d.urgency !== "unknown";
  const dirty =
    JSON.stringify(fields(d)) !== JSON.stringify(remote) ||
    h.pack !== c.catalog?.pack;
  const teams =
    d.category === remote.category &&
    d.zone === remote.zone &&
    d.description === remote.description
      ? h.draft.dept_clarification
      : undefined;
  const signals = signalLabels(lang);
  const selected = d.selected_services ?? teams?.confirmed ?? [];
  const changedLabel = (key: string, label: string) => (
    <span className="fieldLabel">
      {label}
      {flashing[key] && <em className="justFilled">{k.justFilled}</em>}
    </span>
  );
  function applyVision() {
    if (!vision) return;
    const s = vision.suggestion;
    if (s.suggested_category) update("category", s.suggested_category);
    if (s.urgency_hint && s.urgency_hint !== "unknown")
      update("urgency", s.urgency_hint);
    if (s.summary && (!d.description || d.description.trim().length < 2))
      update("description", s.summary);
    c.setVision(null);
  }
  function touchDescription(text: string) {
    update("description", text);
    focused.current = "description";
  }
  if (pending)
    return (
      <aside className="intakeSidebar">
        <article className="intakeCard">
          <h3>
            <FileCheck2 />{" "}
            {pending.status === "pending"
              ? t[14]
              : j(
                  lang,
                  pending.status === "conflict"
                    ? "syncConflict"
                    : pending.status === "failed"
                      ? "syncFailed"
                      : "syncing",
                )}
          </h3>
          <p>{pending.op.local}</p>
          {pending.status === "conflict" && (
            <button onClick={() => c.resolveConflict(h.chat)}>{t[16]}</button>
          )}
        </article>
      </aside>
    );
  return (
    <aside className="intakeSidebar" aria-label={k.draftTitle}>
      <article
        className={
          "intakeCard draftCard" +
          " expanded" +
          (valid ? " ready" : "") +
          (dirty ? " dirty" : "")
        }
      >
        <div className="intakeHead">
          <h3>
            <FileCheck2 />
            {c.isLocal ? t[18] : k.draftTitle}
          </h3>
          <div className="grow" />
          <button
            type="button"
            className="collapseBtn"
            aria-label={k.hideDraft}
            title={k.hideDraft}
            onClick={onCollapse}
          >
            <ChevronLeft />
          </button>
        </div>
        <div className="row wrap">
          <strong className="badge">{valid ? k.ready : k.draftTitle}</strong>
          <small>{dirty ? k.edited : k.saved}</small>
        </div>
        <div
          className="intakeProgress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
        >
          <div className="bar">
            <i style={{ width: progress.percent + "%" }} />
          </div>
          <span>
            {progress.filled}/{progress.total} · {progress.percent}%{" "}
            {k.progress}
          </span>
        </div>
        {!c.isLocal && (
          <div className="draftChecks" aria-live="polite">
            <strong>
              <ShieldCheck aria-hidden />
              {checks[0]}
            </strong>
            {!!h.draft.entities?.length && (
              <code>{h.draft.entities.join(" ")}</code>
            )}
            {dirty && (
              <small>
                {words(lang)(
                  "Checks reflect the last saved draft",
                  "शेवटच्या जतन केलेल्या मसुद्याची तपासणी",
                  "अंतिम सहेजे मसौदे की जाँच",
                )}
              </small>
            )}
            <span>{checks[1]}</span>
            {policyFields.length > 0 && (
              <button
                type="button"
                className="linkBtn"
                onClick={(e) =>
                  e.currentTarget
                    .closest(".draftCard")
                    ?.querySelector(".policyPanel")
                    ?.scrollIntoView({ block: "center" })
                }
              >
                {words(lang)("Policy questions", "धोरणाचे प्रश्न", "नीति प्रश्न")} ·{" "}
                {policyFields.filter((id) => d.answers?.[id] != null).length}/
                {policyFields.length} ↓
              </button>
            )}
          </div>
        )}
        <dl className="slotChips">
          {(
            [
              ["description", k.description, d.description.trim().length >= 2],
              ["category", k.category, !!d.category],
              ["zone", k.area, !!d.zone],
              ["urgency", k.urgency, !!d.urgency && d.urgency !== "unknown"],
              ["affected", k.affected, !!d.affected],
            ] as [string, string, boolean][]
          ).map(([key, label, done]) => (
            <div
              key={key}
              className={
                "slotChip" +
                (done ? " done" : "") +
                (flashing[key] ? " flash" : "")
              }
            >
              {done ? <Check /> : "·"} {label}
            </div>
          ))}
        </dl>
        <div className="draftFields">
          <label>
            {changedLabel("description", t[9])}
            <textarea
              maxLength={2000}
              value={d.description}
              onFocus={() => (focused.current = "description")}
              onBlur={() => {
                if (focused.current === "description") focused.current = "";
              }}
              onChange={(e) => update("description", e.target.value)}
            />
            <small>{d.description.length}/2000</small>
          </label>
          {vision && (
            <section className="visionCard" aria-label={k.photoSuggest}>
              <h4>
                <Sparkles /> {k.photoSuggest}
                <small className="muted">
                  {vision.provider}
                  {vision.model ? " · " + vision.model : ""}
                </small>
              </h4>
              {c.thumbnail && (
                <img width="84" alt={k.photoSuggest} src={c.thumbnail} />
              )}
              {vision.suggestion.risky && (
                <p className="small late">
                  <TriangleAlert /> {k.protectedRoute}
                </p>
              )}
              {vision.suggestion.summary && (
                <p>
                  <b>{k.description}:</b> {vision.suggestion.summary}
                </p>
              )}
              {vision.suggestion.extracted_text && (
                <details>
                  <summary>{k.extractedText}</summary>
                  <pre>{vision.suggestion.extracted_text}</pre>
                </details>
              )}
              <div className="row wrap">
                {vision.suggestion.suggested_category && (
                  <span className="badge">
                    {k.category}:{" "}
                    {categoryText(vision.suggestion.suggested_category, lang)}
                  </span>
                )}
                {vision.suggestion.urgency_hint !== "unknown" && (
                  <span className="badge">
                    {k.urgency}:{" "}
                    {urgencyText(vision.suggestion.urgency_hint, lang)}
                  </span>
                )}
                <span className="badge">
                  {k.confidence}:{" "}
                  {Math.round(vision.suggestion.confidence * 100)}%
                </span>
                {vision.suggestion.hazard_flags.map((flag) => (
                  <span key={flag} className="badge risk">
                    {k.hazards}: {flag}
                  </span>
                ))}
              </div>
              <div className="row wrap">
                <button type="button" className="primary" onClick={applyVision}>
                  {k.accept}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => c.setVision(null)}
                >
                  {k.dismiss}
                </button>
              </div>
            </section>
          )}
          <div className="grid2">
            <label>
              {changedLabel("category", t[6])}
              <input
                aria-label={j(lang, "service")}
                placeholder={j(lang, "service")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label={t[6]}
                value={d.category}
                onFocus={() => (focused.current = "category")}
                onBlur={() => {
                  if (focused.current === "category") focused.current = "";
                }}
                onChange={(e) => update("category", e.target.value)}
              >
                <option value="">{unresolved ? k.photoUnresolved : "—"}</option>
                {Array.from(
                  new Map(
                    items
                      .filter(
                        (i) =>
                          i.code === d.category ||
                          [i.code, i.label, ...(i.aliases ?? [])]
                            .join(" ")
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                      )
                      .map((i) => [
                        i.code,
                        categoryText(i.code, lang, i.label),
                      ]),
                  ),
                  ([key, value]) => (
                    <option key={key} value={key}>
                      {unresolved && key === d.category
                        ? k.photoUnresolved
                        : value}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              {changedLabel("zone", t[5])}
              <select
                aria-label={t[5]}
                value={d.zone}
                onFocus={() => (focused.current = "zone")}
                onBlur={() => {
                  if (focused.current === "zone") focused.current = "";
                }}
                onChange={(e) => {
                  touchedRef.current.zone = true;
                  update("zone", e.target.value);
                  update("lat", null);
                  update("lon", null);
                  update("location_precision", "taluka");
                }}
              >
                <option value="">—</option>
                {Array.from(new Set(items.map((i) => i.zone)), (z) => (
                  <option key={z} value={z}>
                    {zoneText(z, lang)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {(d.zone || !needsAreaPin(h.draft, c.catalog?.items)) && (
          <PinPicker
            c={c}
            lang={lang}
            value={{
              lat: d.lat ?? null,
              lon: d.lon ?? null,
              zone: d.zone,
              precision: d.location_precision ?? null,
            }}
            onPick={pickPin}
          />
        )}
        <label>
          {changedLabel("locality", k.locality)}
          <input
            value={d.locality ?? ""}
            placeholder={k.localityPlaceholder}
            aria-label={k.locality}
            onFocus={() => (focused.current = "locality")}
            onBlur={() => {
              if (focused.current === "locality") focused.current = "";
            }}
            onChange={(e) => update("locality", e.target.value)}
          />
        </label>
        <div>
          {changedLabel("urgency", t[7])}
          <div className="segment">
            {["low", "normal", "high"].map((u) => (
              <button
                key={u}
                aria-pressed={d.urgency === u}
                onClick={() => update("urgency", u)}
              >
                {urgencyText(u, lang)}
              </button>
            ))}
          </div>
        </div>
        <label>
          {changedLabel("affected", t[8])}
          <input
            aria-label={t[8]}
            type="number"
            min="1"
            value={d.affected || ""}
            onFocus={() => (focused.current = "affected")}
            onBlur={() => {
              if (focused.current === "affected") focused.current = "";
            }}
            onChange={(e) => update("affected", Number(e.target.value) || null)}
          />
        </label>
        {h.draft.urgency_estimate && d.urgency === h.draft.urgency && (
          <small className="urgencyNote" role="status">
            {urgencyNote(h.draft.urgency_estimate, lang)}
          </small>
        )}
        <div className="intakeMeta">
          {c.isLocal && <small>Local · {t[18]}</small>}
          <span className="badge">
            {k.attachments}: {evidenceCount}
            <button
              type="button"
              className="linkBtn"
              aria-label={j(lang, "photo")}
              onClick={() => document.getElementById("file")?.click()}
            >
              <Camera />
            </button>
          </span>
        </div>
        {!c.isLocal && (h.draft.entities ?? []).length > 0 && (
          <label className="row">
            <input
              type="checkbox"
              checked={!!d.consent}
              onChange={(e) => update("consent", e.target.checked)}
            />
            {t[31]}
          </label>
        )}
        <DraftImpact lang={lang} c={c} dirty={dirty} />
        {h.draft.ai_review_required && <strong>{signals.review}</strong>}
        {teams && (
          <section className="signalBox teamChoice">
            <strong>{signals.teams}</strong>
            <small>
              {signals.primary} · {signals.service[teams.primary]}.{" "}
              {signals.help}
            </small>
            <div className="row wrap">
              <button
                type="button"
                aria-pressed={selected.length === 1}
                onClick={() => update("selected_services", [teams.primary])}
              >
                {signals.only}
              </button>
              {teams.candidates
                .filter((x) => x.service !== teams.primary)
                .map((x) => (
                  <button
                    type="button"
                    key={x.service}
                    aria-pressed={selected.includes(x.service)}
                    onClick={() =>
                      update(
                        "selected_services",
                        selected.includes(x.service)
                          ? selected.filter((n) => n !== x.service)
                          : [...selected, x.service],
                      )
                    }
                  >
                    {signals.service[x.service]} · {x.dept}
                  </button>
                ))}
            </div>
          </section>
        )}
        <Additional
          {...{ c, lang, d }}
          set={(next) => {
            touchedRef.current.answers = true;
            touchedRef.current.assisted = true;
            setD(next);
          }}
        />
        {d.zone && (
          <NewsStrip
            c={c}
            lang={lang}
            zone={d.zone}
            category={d.category || undefined}
          />
        )}
        {!c.isLocal && (
          <AppendPanel
            c={c}
            t={t}
            lang={lang}
            draft={d}
            onMergeDraft={(text) => {
              touchDescription(text);
            }}
          />
        )}
        {valid && d.lat == null && (
          <small className="notice">{k.zoneOnlyNotice}</small>
        )}
        <div className="row intakeActions">
          {dirty || h.pack !== c.catalog?.pack ? (
            <button
              type="button"
              className="primary"
              disabled={!valid || c.busy}
              onClick={() => {
                void c.save(d).then((saved) => {
                  if (!saved || prevChat.current !== h.chat) return;
                  touchedRef.current = {};
                  setD((latest) => (latest === d ? saved : latest));
                });
              }}
            >
              {t[2]} <ArrowRight />
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={!valid || c.busy}
              onClick={() => c.confirm()}
            >
              {t[3]} <ArrowRight />
            </button>
          )}
        </div>
      </article>
    </aside>
  );
}

export function ChatLocation({ c, lang }: { c: Client; lang: Locale }) {
  const k = intakeLabelSet(lang);
  const [pin, setPin] = useState<Picked>({
    zone: "",
    lat: null,
    lon: null,
    precision: null,
  });
  return (
    <div className="chatLocation">
      <PinPicker c={c} lang={lang} value={pin} onPick={setPin} inline />
      <button
        className="primary"
        type="button"
        disabled={
          c.busy ||
          pin.lat == null ||
          pin.lon == null ||
          (!c.online && !c.isLocal)
        }
        onClick={() => {
          if (pin.lat != null && pin.lon != null)
            void c.answerLocation({
              lat: pin.lat,
              lon: pin.lon,
              zone: pin.zone,
              location_precision: pin.precision === "gps" ? "gps" : "pin",
            });
        }}
      >
        {k.usePin}
        {pin.lat != null ? " · " + zoneText(pin.zone, lang) : ""}
      </button>
    </div>
  );
}
