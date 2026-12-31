import { useScan } from "./Signals";
import { PolicyPanel } from "./Policy";
import { labels as labLabels, signalLabels } from "@civic/contracts";
import {
  BarChart3,
  Clock,
  Copy,
  History,
  List,
  Map as MapIcon,
  MapPin,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { useQueue, useProof, type Client, type Ticket } from "@civic/contracts";
import {
  type Locale,
  journey as j,
  categoryText,
  departmentText,
  zoneText,
  statusLabel,
  urgencyText,
  intakeLabelSet,
} from "@civic/design";
import { caseMarkers, coordinates, tagLabel } from "@civic/design/useMap";
import type { GeoTag } from "@civic/design/mapTiles";
import { QueueCharts } from "./Charts";
import { CivicMap } from "./CivicMap";

export function useMedia(query: string) {
  const [matches, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const sync = () => set(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query]);
  return matches;
}
export function Drawer({
  lang,
  title,
  close,
  children,
  next,
}: {
  lang: Locale;
  title: string;
  close: () => void;
  children: ReactNode;
  next?: (step: number) => void;
}) {
  const k = intakeLabelSet(lang);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="caseDrawer"
      aria-label={title}
      onCancel={close}
      onKeyDown={(e) => {
        if (
          e.target instanceof Element &&
          e.target.closest("dialog") !== ref.current
        )
          return;
        if (!next) return;
        if (
          (e.target as Element).closest(
            "input,textarea,select,[contenteditable]",
          )
        )
          return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          next?.(e.key === "ArrowDown" ? 1 : -1);
        }
      }}
    >
      <div className="drawerBar">
        <strong>{title}</strong>
        {next && (
          <>
            <button aria-label={k.previousCase} onClick={() => next(-1)}>
              ↑
            </button>
            <button aria-label={k.nextCase} onClick={() => next(1)}>
              ↓
            </button>
          </>
        )}
        <button autoFocus onClick={close} aria-label={k.dismiss}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
function sevClass(r: Ticket) {
  const late =
    !["RESOLVED", "CLOSED"].includes(r.state) &&
    Date.parse(r.deadline) < Date.now();
  if (late) return "sev-overdue";
  if (r.urgency === "high") return "sev-high";
  if (r.urgency === "low" || r.state === "RESOLVED") return "sev-low";
  return "sev-normal";
}
function TicketMeta({
  r,
  lang,
  compact = false,
}: {
  r: Ticket;
  lang: Locale;
  compact?: boolean;
}) {
  const k = intakeLabelSet(lang);
  const copy = (value: string) =>
    void navigator.clipboard?.writeText(value).catch(() => {});
  const deadline = r.deadline
    ? new Date(r.deadline).toLocaleDateString(lang, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
  const coords = coordinates(r)
    ? `${r.location!.lat!.toFixed(5)}, ${r.location!.lon!.toFixed(5)}`
    : "";
  return (
    <div className="kvGroup">
      <div className="kvCard">
        <div className="kvRow">
          <span>{k.category}</span>
          <span className="kvChip">{categoryText(r.category, lang)}</span>
        </div>
        <div className="kvRow">
          <span>{k.status}</span>
          <span className="kvChip outline">{statusLabel(r.state, lang)}</span>
        </div>
        <div className="kvRow">
          <span>{j(lang, "due")}</span>
          <strong>{deadline}</strong>
        </div>
      </div>
      <div className="kvCard">
        <div className="kvRow">
          <span>{k.locality}</span>
          <span className="kvVal">
            {r.location?.locality || zoneText(r.zone, lang)}
            {!compact && (
              <button
                type="button"
                className="iconBtn"
                aria-label={`${k.copyValue} · ${k.locality}`}
                onClick={() =>
                  copy(r.location?.locality || zoneText(r.zone, lang))
                }
              >
                <Copy />
              </button>
            )}
          </span>
        </div>
        <div className="kvRow">
          <span>{k.coordinates}</span>
          <span className="kvVal">
            {coords || k.unpinned}
            {!compact && coords && (
              <button
                type="button"
                className="iconBtn"
                aria-label={`${k.copyValue} · ${k.coordinates}`}
                onClick={() => copy(coords)}
              >
                <Copy />
              </button>
            )}
          </span>
        </div>
        {!compact && (
          <div className="kvRow">
            <span>{k.area}</span>
            <strong>{zoneText(r.zone, lang)}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
function slaDelta(r: Ticket, lang: Locale): { text: string; late: boolean } {
  const k = intakeLabelSet(lang);
  if (["RESOLVED", "CLOSED"].includes(r.state)) {
    const dt = r.deadline
      ? new Date(r.deadline).toLocaleDateString(lang, {
          day: "numeric",
          month: "short",
        })
      : "—";
    return { text: `${statusLabel(r.state, lang)} · ${dt}`, late: false };
  }
  const diffMs = Date.parse(r.deadline) - Date.now();
  const absHours = Math.max(1, Math.round(Math.abs(diffMs) / 3600000));
  const label =
    absHours >= 48 ? `${Math.round(absHours / 24)}d` : `${absHours}h`;
  return diffMs < 0
    ? { text: `${k.lateBy} ${label}`, late: true }
    : { text: `${k.dueIn} ${label}`, late: false };
}
export function OfficerMap({
  c,
  lang,
  children,
  tools,
  scope,
  header,
}: {
  c: Client;
  lang: Locale;
  children: (r: Ticket) => ReactNode;
  tools: ReactNode;
  scope?: { department?: string; zone?: string };
  header?: ReactNode;
}) {
  const [lab, showLab] = useState(false);
  const q = useQueue(c, scope),
    k = intakeLabelSet(lang),
    wide = useMedia("(min-width:1024px)");
  const [mode, changeMode] = useState(""),
    [id, setId] = useState(""),
    [revision, refocus] = useState(0),
    [cat, setCat] = useState(""),
    [only, toggle] = useState(false),
    [filterOpen, setFilterOpen] = useState(false);
  function select(ref: string) {
    setId(ref);
    refocus((n) => n + 1);
  }
  function change(nextMode: string) {
    if (nextMode === "list" || nextMode === "history") select("");
    changeMode(nextMode);
  }
  const view =
    mode === "split" && !wide ? "map" : mode || (wide ? "split" : "map");
  const isMapView = view === "map" || view === "split";
  const allCases = q.scoped;
  useEffect(() => {
    select("");
    setCat("");
    toggle(false);
    setFilterOpen(false);
    if (scope) change(scope.department && !wide ? "list" : "");
  }, [scope?.department, scope?.zone]);
  const late = (r: Ticket) =>
    !["RESOLVED", "CLOSED"].includes(r.state) &&
    Date.parse(r.deadline) < Date.now();
  const activeCount = allCases.filter(
    (r) => !["CLOSED", "RESOLVED"].includes(r.state),
  ).length;
  const overdueCount = allCases.filter((r) => late(r)).length;
  const workingCount = allCases.filter((r) => r.state === "IN_PROGRESS").length;
  const waitingCount = allCases.filter((r) => r.state === "RESOLVED").length;
  const closedCount = allCases.filter((r) => r.state === "CLOSED").length;
  const reopenedCount = allCases.filter((r) => r.state === "REOPENED").length;
  const pinnedAllCount = allCases.filter((r) => !!coordinates(r)).length;
  const pinPct = allCases.length
    ? Math.round((pinnedAllCount / allCases.length) * 100)
    : 0;
  const onTrackCount = Math.max(0, activeCount - overdueCount);

  const historyBase = allCases
    .filter((r) => ["CLOSED", "RESOLVED", "REOPENED"].includes(r.state))
    .sort((a, b) => Date.parse(b.deadline) - Date.parse(a.deadline));
  const qText = q.search.trim().toLowerCase();
  const historyRows = historyBase.filter(
    (r) =>
      (!cat || r.category === cat) &&
      (!q.urgency || r.urgency === q.urgency) &&
      (!qText ||
        [
          r.ref,
          r.category,
          categoryText(r.category, lang),
          r.zone,
          r.description,
          r.location?.locality,
        ]
          .join(" ")
          .toLowerCase()
          .includes(qText)),
  );

  const categories = Array.from(
    new Set([
      ...(cat ? [cat] : []),
      ...(view === "history" ? historyBase : q.rows).map((r) => r.category),
    ]),
  );
  const [byImpact, sortImpact] = useState(false);
  const filteredRows = cat ? q.rows.filter((r) => r.category === cat) : q.rows;
  const visibleRows = byImpact
    ? [...filteredRows].sort(
        (a, b) => (b.impact?.score ?? -1) - (a.impact?.score ?? -1),
      )
    : filteredRows;
  const markers = caseMarkers(
      view === "history" ? historyRows : visibleRows,
      lang,
    ),
    unpinned = visibleRows.filter((r) => !coordinates(r)),
    rows = only ? unpinned : visibleRows;
  const pool = view === "history" ? historyRows : rows;
  const ticket = pool.find((r) => r.ref === id);
  const showMap = isMapView || !!ticket;
  useEffect(() => {
    if ((!wide || !ticket) && !filterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key !== "Escape") return;
      if (filterOpen) setFilterOpen(false);
      else if (wide && ticket) select("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wide, ticket, filterOpen]);
  function next(n: number) {
    if (ticket)
      select(pool[(pool.indexOf(ticket) + n + pool.length) % pool.length].ref);
  }
  const kpiBar = (
    <div className="officerKpis" role="group" aria-label={k.insights}>
      <button
        type="button"
        className={
          "kpiCard" +
          (q.filter === "active" && isMapView && !only ? " active" : "")
        }
        onClick={() => {
          q.setFilter("active");
          toggle(false);
          if (view === "history" || view === "insights")
            change(wide ? "split" : "map");
        }}
      >
        <span>{k.kpiActive}</span>
        <strong>{activeCount}</strong>
      </button>
      <button
        type="button"
        className={"kpiCard danger" + (q.filter === "delayed" ? " active" : "")}
        onClick={() => {
          q.setFilter("delayed");
          toggle(false);
          if (view === "history" || view === "insights")
            change(wide ? "split" : "map");
        }}
      >
        <span>{k.kpiOverdue}</span>
        <strong>{overdueCount}</strong>
      </button>
      <button
        type="button"
        className={"kpiCard warn" + (q.filter === "working" ? " active" : "")}
        onClick={() => {
          q.setFilter("working");
          toggle(false);
          if (view === "history" || view === "insights")
            change(wide ? "split" : "map");
        }}
      >
        <span>{k.kpiWorking}</span>
        <strong>{workingCount}</strong>
      </button>
      <button
        type="button"
        className={"kpiCard" + (q.filter === "waiting" ? " active" : "")}
        onClick={() => {
          q.setFilter("waiting");
          toggle(false);
          if (view === "history" || view === "insights")
            change(wide ? "split" : "map");
        }}
      >
        <span>{k.kpiWaiting}</span>
        <strong>{waitingCount}</strong>
      </button>
      <button
        type="button"
        className={"kpiCard ok" + (view === "history" ? " active" : "")}
        onClick={() => {
          toggle(false);
          change("history");
        }}
      >
        <span>{k.historyTab}</span>
        <strong>{historyBase.length}</strong>
      </button>
      <button
        type="button"
        className="kpiCard"
        onClick={() => {
          toggle(false);
          change(wide ? "split" : "map");
        }}
      >
        <span>{k.kpiPinned}</span>
        <strong>
          {pinnedAllCount}/{allCases.length}
        </strong>
      </button>
    </div>
  );
  const topBar = (
    <div className="floatingFilters">
      <div className="catPills">
        <button
          type="button"
          className={!cat ? "chip active" : "chip"}
          aria-pressed={!cat}
          onClick={() => setCat("")}
        >
          {j(lang, "all")}{" "}
          {view === "history" ? historyBase.length : q.rows.length}
        </button>
        {categories.map((code) => (
          <button
            type="button"
            key={code}
            className={cat === code ? "chip active" : "chip"}
            aria-pressed={cat === code}
            onClick={() => setCat(cat === code ? "" : code)}
          >
            {categoryText(code, lang)}
          </button>
        ))}
      </div>
      <div className="barActions">
        <button
          type="button"
          className="sortImpact"
          aria-pressed={byImpact}
          onClick={() => sortImpact(!byImpact)}
        >
          {signalLabels(lang).sort}
        </button>
        <input
          type="search"
          placeholder={j(lang, "query")}
          aria-label={j(lang, "query")}
          value={q.search}
          onChange={(e) => q.setSearch(e.target.value)}
        />
        <button
          type="button"
          className="darkPill"
          aria-pressed={view === "list"}
          onClick={() => {
            change(view === "list" ? (wide ? "split" : "map") : "list");
            toggle(false);
          }}
        >
          {view === "list" ? <MapIcon /> : <List />}
          {view === "list" ? k.map : k.list}
        </button>
        <button
          type="button"
          className="iconSquare"
          aria-label={k.urgency}
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen(!filterOpen)}
        >
          <SlidersHorizontal />
        </button>
      </div>
      {filterOpen && (
        <div className="filterPop">
          <label>
            {k.urgency}
            <select
              aria-label={k.urgency}
              value={q.urgency}
              onChange={(e) => q.setUrgency(e.target.value)}
            >
              <option value="">{j(lang, "all")}</option>
              {["low", "normal", "high"].map((v) => (
                <option key={v} value={v}>
                  {urgencyText(v, lang)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setFilterOpen(false);
              change("insights");
            }}
          >
            <BarChart3 /> {k.insights}
          </button>
        </div>
      )}
    </div>
  );
  const bottomBar = (
    <div className="mapStatusBar">
      {q.tabs.map((tab) => (
        <button
          type="button"
          key={tab.key}
          aria-pressed={q.filter === tab.key && !only}
          onClick={() => {
            q.setFilter(tab.key);
            toggle(false);
          }}
        >
          <i className={"statusDot " + tab.key} />
          {j(lang, tab.key)} {tab.count}
        </button>
      ))}
      <button
        type="button"
        title={k.unpinned}
        aria-pressed={only}
        onClick={() => {
          const nextOnly = !only;
          toggle(nextOnly);
          if (nextOnly) change("list");
        }}
      >
        <i className="statusDot approx" />
        {k.unpinnedShort} {unpinned.length}
      </button>
    </div>
  );
  const popover =
    ticket && !scope ? (
      <>
        <div className="popHead">
          <div>
            <strong>{ticket.ref}</strong>
            <div className="pillRow">
              <span className={"sevPill " + sevClass(ticket)}>
                {late(ticket)
                  ? j(lang, "delayed")
                  : urgencyText(ticket.urgency ?? "unknown", lang)}
              </span>
              <span className="kvChip outline">
                {statusLabel(ticket.state, lang)}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="iconBtn"
            aria-label={k.dismiss}
            onClick={() => select("")}
          >
            <X />
          </button>
        </div>
        <TicketMeta r={ticket} lang={lang} compact />
      </>
    ) : undefined;
  const mobileTabs = !wide && (
    <div
      className="officerMobileTabs"
      role="tablist"
      aria-label={j(lang, "queue")}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isMapView}
        onClick={() => {
          change("map");
          toggle(false);
        }}
      >
        <MapIcon /> {k.map}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "list"}
        onClick={() => {
          change("list");
          toggle(false);
        }}
      >
        <List /> {k.queueTab}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "history"}
        onClick={() => {
          change("history");
          toggle(false);
        }}
      >
        <History /> {k.historyTab}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "insights"}
        onClick={() => {
          change("insights");
          toggle(false);
        }}
      >
        <BarChart3 /> {k.insightsShort}
      </button>
    </div>
  );
  const renderCaseRow = (r: Ticket) => {
    const due = slaDelta(r, lang);
    const hasPin = !!coordinates(r);
    return (
      <button
        type="button"
        key={r.ref}
        className="queueRow"
        aria-pressed={r === ticket}
        ref={(el) => {
          if (el && r === ticket) el.scrollIntoView({ block: "nearest" });
        }}
        onClick={() => select(r.ref)}
      >
        <div className="row wrap">
          <span className={"sevPill " + sevClass(r)}>
            {late(r)
              ? j(lang, "delayed")
              : urgencyText(r.urgency ?? "unknown", lang)}
          </span>
          <small className="queueRef">
            {r.ref} · {zoneText(r.zone, lang)}
          </small>
          <span className="grow" />
          <span className={"duePill" + (due.late ? " late" : "")}>
            <Clock /> {due.text}
          </span>
        </div>
        <strong>{categoryText(r.category, lang)}</strong>
        {r.route_hint && (
          <span className="routeHint">
            {j(lang, "checkRoute")} ·{" "}
            {departmentText(r.route_hint.department, lang)}
          </span>
        )}
        <span className="queueDesc">
          {r.description || r.location?.locality || "—"}
        </span>
        <div className="row wrap queueFoot">
          {r.impact && (
            <span className={"signalChip " + r.impact.tier}>
              {signalLabels(lang).impact} {r.impact.score} ·{" "}
              {signalLabels(lang).tier[r.impact.tier]}
            </span>
          )}
          <span className="kvChip outline">{statusLabel(r.state, lang)}</span>
          {c.auth?.role === "admin" && r.department && (
            <span className="kvChip outline">
              {departmentText(r.department, lang)}
            </span>
          )}
          <small>
            {hasPin ? r.location?.locality || k.pinned : k.unpinned}
          </small>
          {(r.supporters ?? 1) > 1 && (
            <small>
              · {r.supporters} {j(lang, "reports")}
            </small>
          )}
        </div>
      </button>
    );
  };
  return (
    <section className={"officerShell" + (header ? " hasHeader" : "")}>
      <nav className="officerRail" aria-label={j(lang, "queue")}>
        <button
          aria-label={labLabels(lang).title}
          title={labLabels(lang).title}
          onClick={() => showLab(true)}
        >
          <SlidersHorizontal />
          <span>
            {lang === "en" ? "Policy" : lang === "hi" ? "नीति" : "धोरण"}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={isMapView && !only}
          onClick={() => {
            change(wide ? "split" : "map");
            toggle(false);
          }}
        >
          <MapIcon />
          <span>{k.map}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === "list" && !only}
          onClick={() => {
            change("list");
            toggle(false);
          }}
        >
          <List />
          <span>{k.queueTab}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === "history"}
          onClick={() => {
            change("history");
            toggle(false);
          }}
        >
          <History />
          <span>{k.historyTab}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === "insights"}
          onClick={() => {
            change("insights");
            toggle(false);
          }}
        >
          <BarChart3 />
          <span>{k.insightsShort}</span>
        </button>
        <button
          type="button"
          aria-pressed={only}
          title={`${k.unpinned} (${unpinned.length})`}
          onClick={() => {
            toggle(!only);
            if (!only) change("list");
          }}
        >
          <MapPin />
          <span>{k.unpinnedShort}</span>
          {unpinned.length > 0 && (
            <b className="railBadge">{unpinned.length}</b>
          )}
        </button>
      </nav>
      <div className="officerStage">
        {lab && (
          <Drawer
            lang={lang}
            title={labLabels(lang).title}
            close={() => showLab(false)}
          >
            <PolicyPanel {...{ c, lang }} />
          </Drawer>
        )}
        {header}
        {kpiBar}
        {mobileTabs}
        {view === "insights" ? (
          <div className="insightsStage scroll">
            <div className="insightsGrid">
              <section className="insightCard">
                <h3>{k.slaHealth}</h3>
                <div className="slaBars">
                  {[
                    [k.onTrack, onTrackCount, "#059669"],
                    [k.kpiOverdue, overdueCount, "#dc2626"],
                    [k.kpiWorking, workingCount, "#d97706"],
                    [k.kpiWaiting, waitingCount, "#0284c7"],
                    [j(lang, "closedCases"), closedCount, "#0f766e"],
                    [k.reopened, reopenedCount, "#9333ea"],
                  ].map(([label, val, color]) => (
                    <div key={String(label)} className="slaBarRow">
                      <div>
                        <span>{label}</span>
                        <b>{val}</b>
                      </div>
                      <div className="stageTrack">
                        <i
                          style={{
                            width:
                              (allCases.length
                                ? (100 * Number(val)) / allCases.length
                                : 0) + "%",
                            background: String(color),
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pinCov">
                  <span>{k.pinCoverage}</span>
                  <b>
                    {pinnedAllCount}/{allCases.length} ({pinPct}%)
                  </b>
                </div>
                <div className="stageTrack">
                  <i
                    style={{
                      width: pinPct + "%",
                      background: "var(--t)",
                    }}
                  />
                </div>
              </section>
              <div className="insightCard">
                <QueueCharts c={c} lang={lang} rows={q.rows} />
              </div>
            </div>
            <section className="insightCard deptToolsCard">
              <h3>{k.deptTools}</h3>
              {tools}
            </section>
          </div>
        ) : (
          <div
            className={
              "caseViews " +
              (view === "history" ? "list" : view) +
              (ticket && wide ? " hasTicket" : "")
            }
          >
            {ticket && wide && (
              <aside
                role="dialog"
                aria-label={ticket.ref}
                className="smartCard"
              >
                <div className="smartHead">
                  <div>
                    <h2>{ticket.ref}</h2>
                    <div className="pillRow">
                      <span className={"sevPill " + sevClass(ticket)}>
                        {late(ticket)
                          ? j(lang, "delayed")
                          : urgencyText(ticket.urgency ?? "unknown", lang)}
                      </span>
                      <span className="kvChip outline">
                        {statusLabel(ticket.state, lang)}
                      </span>
                    </div>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="iconBtn"
                      aria-label={k.previousCase}
                      onClick={() => next(-1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="iconBtn"
                      aria-label={k.nextCase}
                      onClick={() => next(1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="iconBtn"
                      aria-label={k.dismiss}
                      onClick={() => select("")}
                    >
                      <X />
                    </button>
                  </div>
                </div>
                <div className="smartScroll" key={ticket.ref}>
                  {c.error && <p role="alert">{c.error}</p>}
                  <TicketMeta r={ticket} lang={lang} />
                  <div className="smartBody">{children(ticket)}</div>
                </div>
              </aside>
            )}
            {showMap && (
              <CivicMap
                lang={lang}
                online={c.online}
                markers={markers}
                selected={ticket?.ref}
                selectedZone={ticket?.zone}
                selectionRevision={revision}
                onOpen={select}
                topBar={topBar}
                bottomBar={bottomBar}
                popover={wide ? popover : undefined}
              />
            )}
            {!ticket &&
              (view === "list" || view === "history" || view === "split") && (
                <div className="caseList">
                  {(view === "list" || view === "history") && topBar}
                  {view === "history" && (
                    <div className="historySummary">
                      <div>
                        <strong>{k.historyTab}</strong>
                        <small className="muted">{k.historySub}</small>
                      </div>
                      <div className="row wrap">
                        <span className="kvChip outline">
                          {j(lang, "closed")} · {closedCount}
                        </span>
                        <span className="kvChip outline">
                          {j(lang, "waiting")} · {waitingCount}
                        </span>
                        <span className="kvChip outline">
                          {k.reopened} · {reopenedCount}
                        </span>
                      </div>
                    </div>
                  )}
                  {!pool.length && (
                    <p className="emptyNote">
                      {view === "history" ? k.historyEmpty : j(lang, "none")}
                    </p>
                  )}
                  {pool.map(renderCaseRow)}
                  {view === "list" && bottomBar}
                </div>
              )}
          </div>
        )}
        {ticket && !wide && (
          <Drawer
            lang={lang}
            title={ticket.ref}
            close={() => select("")}
            next={next}
          >
            {c.error && <p role="alert">{c.error}</p>}
            <TicketMeta r={ticket} lang={lang} />
            {children(ticket)}
          </Drawer>
        )}
      </div>
    </section>
  );
}
export function CompletionCard({
  c,
  r,
  lang,
}: {
  c: Client;
  r: Ticket;
  lang: Locale;
}) {
  const k = intakeLabelSet(lang),
    spot = coordinates(r);
  const [data, preview] = useState(""),
    [photoSeq, bumpSeq] = useState(0),
    [tag, set] = useState<GeoTag>(),
    [confirmed, check] = useState(false);
  const screening = useScan(c, lang, data);
  const reader = useRef<FileReader | null>(null);
  useEffect(() => () => reader.current?.abort(), []);
  return (
    <section className="completion">
      <label>
        {j(lang, "after")} · JPEG / PNG · 5 MB
        <input
          type="file"
          accept="image/jpeg,image/png"
          onChange={(e) => {
            reader.current?.abort();
            preview("");
            check(false);
            set(undefined);
            const file = e.target.files?.[0];
            if (!file) return;
            if (
              !["image/jpeg", "image/png"].includes(file.type) ||
              !file.size ||
              file.size > 5000000
            ) {
              c.fail("JPEG / PNG · 5 MB");
              return;
            }
            const read = new FileReader();
            reader.current = read;
            read.onerror = () => c.fail(k.photoFailed);
            read.onload = () => {
              bumpSeq((n) => n + 1);
              preview(String(read.result));
            };
            read.readAsDataURL(file);
          }}
        />
      </label>
      {data && (
        <>
          <img alt={j(lang, "after")} src={data} />
          {screening.badge}
          <CivicMap
            key={photoSeq}
            lang={lang}
            online={c.online}
            spot={spot}
            markers={caseMarkers([r], lang)}
            onPick={(p) => {
              set(p);
              check(false);
            }}
          />
          {tag && (
            <>
              <strong>
                {tagLabel(tag, lang, spot, r.completion_max_distance_m)}
              </strong>
              <label className="row">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => check(e.target.checked)}
                />
                {k.confirmSpot}
              </label>
            </>
          )}
          <button
            className="primary"
            disabled={screening.disabled || c.busy || (!!tag && !confirmed)}
            onClick={() => c.run(() => c.complete(r, data.split(",")[1], tag))}
          >
            {screening.warning
              ? signalLabels(lang).submitReview
              : k.submitPhoto}
          </button>
        </>
      )}
    </section>
  );
}
export function StaffProof({
  c,
  r,
  children,
}: {
  c: Client;
  r: Ticket;
  children: (
    proof: NonNullable<ReturnType<typeof useProof>["photos"]>,
  ) => ReactNode;
}) {
  const proof = useProof(c, r);
  return proof.photos ? children(proof.photos) : null;
}

export function CaseLocation({
  c,
  r,
  lang,
}: {
  c: Client;
  r: Ticket;
  lang: Locale;
}) {
  const [expanded, expand] = useState(false);
  const k = intakeLabelSet(lang);
  return (
    <>
      {" "}
      {coordinates(r) && (
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>{r.location?.locality || k.map}</summary>
          {expanded && (
            <CivicMap
              lang={lang}
              online={c.online}
              spot={coordinates(r)}
              markers={caseMarkers([r], lang)}
            />
          )}
          <button
            onClick={() =>
              void navigator.clipboard
                ?.writeText([r.location?.lat, r.location?.lon].join(", "))
                .catch(() => {})
            }
          >
            <Copy />
            {r.location?.lat}, {r.location?.lon}
          </button>
        </details>
      )}
    </>
  );
}
