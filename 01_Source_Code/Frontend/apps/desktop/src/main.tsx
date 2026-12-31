import { ImpactMeter, NewsCards, ScanBadge, useScan } from "./Signals";
/// <reference types="vite/client" />
import { CasePolicy } from "./Policy";
import {
  OfficerMap,
  CaseLocation,
  CompletionCard,
  StaffProof,
  useMedia,
  Drawer,
} from "./OfficerMap";
import { tagLabel, areaMarkers, coordinates } from "@civic/design/useMap";
import { CivicMap } from "./CivicMap";
import { StreetLayer } from "./StreetLayer";
import {
  words,
  reportLabels,
  signalLabels,
  useChatTeams,
  useProof,
  usePassport,
  useDelay,
  delayReasons,
  useMatch,
  useTracker,
  useTelegram,
  trackingTarget,
  trackingLink,
  trackingQR,
  notificationKind,
  type StaffPhoto,
  type Proof,
  risk,
  radarColor,
  useAdminWorkspace,
} from "@civic/contracts";
import { AreaChart } from "./Charts";
import { Community } from "./Community";
import { AdminSummary, TransferPanel } from "./Admin";
import {
  ChatLocation,
  IntakeSidebar,
  NewsStrip,
  DraftContents,
} from "./Intake";
import { HelplineDialog } from "./HelplineCall";
import { helplineBadge } from "@civic/design/helpline";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import {
  labels,
  journey as j,
  delayText,
  reviewNotes,
  passportView,
  radarText,
  legend,
  signInError,
  referenceError,
  milestone,
  localDate,
  Locale,
  homeActions,
  mapFrame,
  pinControls,
  needsAreaPin,
  attribution,
  mapCopy,
  pinPath,
  nandedTalukas,
  statusLabel,
  talukaName,
  threadLabels,
  welcome,
  localizeError,
  quickChips,
  voiceLabel,
  categoryText,
  urgencyText,
  zoneText,
  intakeLabelSet,
  draftCompletion,
  modeLabel,
} from "@civic/design";
import {
  Client,
  type AnalyzedPhoto,
  fields,
  useChat,
  Vault,
  Ticket,
  Activity as ActivityEvent,
  CallbackContact,
  CaseThreadState,
  RegionalAdvisory,
  RegionSummary,
} from "@civic/contracts";
import {
  Activity,
  Bell,
  ArrowUp,
  Sparkles,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  MapPinned,
  Globe2,
  ImagePlus,
  LogOut,
  Mic,
  Moon,
  Phone,
  Snowflake,
  Minus,
  Maximize,
  PanelLeft,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Sun,
  TriangleAlert,
  X,
  MessagesSquare,
  Waypoints,
  FileCheck2,
  Volume2,
} from "lucide-react";
import "./style.css";
declare global {
  interface Window {
    vault?: Vault;
  }
}
const uuid = () => crypto.randomUUID();
const TTS_LANG: Record<string, string> = {
  en: "en-IN",
  mr: "mr-IN",
  hi: "hi-IN",
};
function speakText(text: string | undefined, lang?: string) {
  if (!text || typeof window === "undefined") return;
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = TTS_LANG[lang ?? ""] ?? "en-IN";
    const voice = synth
      .getVoices()
      .find(
        (v) =>
          v.localService &&
          v.lang.replace("_", "-").toLowerCase() ===
            utterance.lang.toLowerCase(),
      );
    if (!voice) return;
    utterance.voice = voice;
    utterance.rate = 1;
    synth.speak(utterance);
  } catch {
    /* speech engine unavailable; text remains visible */
  }
}
function stopSpeaking() {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}
function QuickChips({ c, lang }: { c: Client; lang: Locale }) {
  const chipLang = c.current?.draft.lang || lang;
  const chips = quickChips(c.current?.draft, c.catalog?.items ?? [], chipLang);
  if (
    !c.current?.draft?.missing?.length ||
    !chips.length ||
    c.ticket ||
    c.pending.some((p) => p.op.local === c.chat)
  )
    return null;
  return (
    <div
      className="quickChips"
      role="group"
      aria-label={voiceLabel("quickFill", lang)}
    >
      {chips.map((chip) => (
        <button
          key={chip.field + chip.text}
          type="button"
          disabled={c.busy}
          onClick={() => void c.answerChip(chip)}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
function Brand() {
  return (
    <strong className="brand">
      <img
        width={38}
        height={38}
        alt=""
        src={
          new URL("../../../packages/design/civicresolve.svg", import.meta.url)
            .href
        }
      />
      CivicResolve
    </strong>
  );
}
function Orb({ active = false }) {
  return (
    <div className={"orb " + (active ? "active" : "")}>
      <i />
      <i />
      <i />
    </div>
  );
}
const target = trackingTarget(location.href);
function ShareTracking({
  reference,
  lang,
}: {
  reference: string;
  lang: Locale;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const [svg, setSvg] = useState("");
  const link = trackingLink(
    reference,
    lang,
    /^https?:$/.test(location.protocol)
      ? location.origin
      : import.meta.env.VITE_PUBLIC_SITE_URL,
  );
  function share() {
    setCopied(false);
    setSvg(trackingQR(link));
    dialog.current?.showModal();
    void navigator.clipboard
      ?.writeText(link)
      .then(() => setCopied(true))
      .catch(() => {
        /* The selectable link remains available. */
      });
  }
  return (
    <>
      <button type="button" onClick={share}>
        <Copy />
        {j(lang, "share")}
      </button>
      <dialog
        ref={dialog}
        className="shareDialog"
        aria-label={j(lang, "share")}
      >
        <strong>{j(lang, "qr")}</strong>
        {svg && (
          <img
            alt={j(lang, "qr")}
            src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)}
          />
        )}
        <p dir="ltr">{link}</p>
        <small role="status">{copied && j(lang, "copied")}</small>
        <button type="button" onClick={() => dialog.current?.close()}>
          {j(lang, "dismiss")}
        </button>
      </dialog>
    </>
  );
}
function Timeline({
  c,
  lang,
  reference = "",
  version,
}: {
  c: Client;
  lang: Locale;
  reference?: string;
  version?: number;
}) {
  const [ref, change] = useState(reference || target.ref);
  const { steps, error: problem } = useTracker(c, ref, version);
  const error = referenceError(lang, ref, problem);
  const [audit, show] = useState(false);
  return (
    <details open={!!(reference || target.ref)} className="tracker">
      <summary>
        {reference ? "TrustLoop · " + j(lang, "timeline") : j(lang, "track")}
        {!reference && c.following.length > 0
          ? " · " + j(lang, "following") + " " + c.following.length
          : ""}
      </summary>
      {!reference && (
        <>
          <input
            placeholder={j(lang, "reference") + " · CR-…"}
            maxLength={19}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            aria-label={j(lang, "reference")}
            value={ref}
            onChange={(e) => change(e.target.value.trim().toUpperCase())}
          />
          {c.following.map((f) => (
            <div key={f.ref}>
              <button type="button" onClick={() => change(f.ref)}>
                {j(lang, "following")} · {talukaName(f.zone, lang)} ·{" "}
                {f.category} · {statusLabel(f.state, lang)}
              </button>
              {f.can_signal && ref === f.ref && (
                <>
                  <p>Civic Proof Circle · {j(lang, "signal")}</p>
                  <button type="button" onClick={() => c.signal(f, "active")}>
                    {j(lang, "activeSignal")}
                  </button>
                  <button type="button" onClick={() => c.signal(f, "fixed")}>
                    {j(lang, "fixedSignal")}
                  </button>
                </>
              )}
            </div>
          ))}
        </>
      )}
      {error && <small role="alert">{error}</small>}
      {steps.length > 0 && (
        <>
          {!c.cases.some(
            (t) => t.ref === ref && (t.hidden || t.restricted),
          ) && <ShareTracking key={ref} reference={ref} lang={lang} />}
          {c.auth?.role === "citizen" &&
            steps.some((x) => x.stage === "Photo submitted for review") &&
            ["Citizen confirmed", "Awaiting citizen confirmation"].includes(
              steps.at(-1)?.stage ?? "",
            ) && <Community c={c} lang={lang} reference={ref} />}
          <p>{j(lang, "trust")}</p>
          <ol>
            {steps.map((step) => (
              <li key={step.audit}>
                <b>{milestone(lang, step.stage)}</b>
                {step.target && <span> · {localDate(lang, step.target)}</span>}
                <small>
                  {step.department} · {milestone(lang, step.role)} ·{" "}
                  {localDate(lang, step.at)}
                </small>
                {audit && <small className="audit">{step.audit}</small>}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="textAction"
            aria-pressed={audit}
            onClick={() => show(!audit)}
          >
            <ShieldCheck />
            {j(lang, "audit")} {audit ? "−" : "+"}
          </button>
        </>
      )}
    </details>
  );
}

function Comparison({ photos, lang }: { photos: Proof; lang: Locale }) {
  return (
    <div className="grid2 comparison">
      {(["before", "after"] as const).map((key) => (
        <figure key={key}>
          <figcaption>{j(lang, key)}</figcaption>
          {photos[key] ? (
            <img
              alt={j(lang, key)}
              src={"data:image/jpeg;base64," + photos[key]}
            />
          ) : (
            <small>{j(lang, "absent")}</small>
          )}
        </figure>
      ))}
      {photos.geotag && <small>{tagLabel(photos.geotag, lang)}</small>}
    </div>
  );
}
function Finish({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const [eta, setEta] = useState("");
  const k = intakeLabelSet(lang);
  return (
    <div className="notice">
      <label>
        {labels[lang][59]}
        {r.estimate ? (
          <span>{new Date(r.estimate).toLocaleString()}</span>
        ) : (
          <input
            type="datetime-local"
            value={eta}
            onChange={(e) => setEta(e.target.value)}
          />
        )}
      </label>
      {!r.estimate && (
        <button
          disabled={!eta || c.busy}
          onClick={() => c.estimate(r, new Date(eta))}
        >
          {k.shareEta}
        </button>
      )}
      <CompletionCard c={c} r={r} lang={lang} />
    </div>
  );
}
function DraftCard({ c, t, lang }: { c: Client; t: string[]; lang: Locale }) {
  const h = c.current!;
  const d = fields(h.draft);
  const [editing, edit] = useState(false);
  const match = useMatch(c, !editing);
  const k = intakeLabelSet(lang);
  const pending = c.pending.find((p) => p.op.local === h.chat);
  if (pending)
    return (
      <article>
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
        {pending.status === "conflict" && (
          <button onClick={() => c.resolveConflict(h.chat)}>{t[16]}</button>
        )}
      </article>
    );
  if (editing)
    return (
      <Drawer lang={lang} title={t[16]} close={() => edit(false)}>
        <DraftContents c={c} lang={lang} t={t} onCollapse={() => edit(false)} />
      </Drawer>
    );
  const items = c.catalog?.items ?? [];
  const valid =
    d.description.trim().length >= 2 &&
    items.some((i) => i.code === d.category && i.zone === d.zone) &&
    !!d.affected &&
    d.urgency !== "unknown";
  return (
    <article className="draftCard ready">
      <button className="row" onClick={() => edit(true)}>
        <FileCheck2 />
        {valid ? k.ready : t[16]} · {draftCompletion(d).filled}/5
        <ChevronRight />
      </button>
      {valid && (
        <dl className="draftSummary">
          <div className="draftMessage">
            <dt>{t[9]}</dt>
            <dd>{d.description}</dd>
          </div>
          {[
            [
              t[6],
              categoryText(
                d.category,
                lang,
                items.find((i) => i.code === d.category)?.label,
              ),
            ],
            [t[5], zoneText(d.zone, lang)],
            [t[7], urgencyText(d.urgency, lang)],
            [t[8], String(d.affected)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {match && (
        <div className="notice">
          <b>
            {match.count
              ? match.count + " " + j(lang, "reports")
              : j(lang, "similar")}
          </b>
          <small>
            {zoneText(d.zone, lang)} · {categoryText(d.category, lang)} ·{" "}
            {new Date(match.created).toLocaleString()}
          </small>
          <p>{j(lang, "follow")}</p>
          <button
            className="secondary"
            disabled={c.busy}
            onClick={() => c.join(match)}
          >
            {j(lang, "join")}
          </button>
        </div>
      )}
      <button className="primary" onClick={() => edit(true)}>
        {t[16]} <ArrowRight />
      </button>
    </article>
  );
}
const actionLabels: Record<string, string> = {
  review_required: "Officer review requested",
  work_order: "Work order",
  mock_ack: "Simulated acknowledgement",
  digital_receipt: "Digital receipt issued",
  demo_routing_entry: "Simulated routing entry",
  verified_mock_completion: "Simulated receipt verified",
  officer_eta: "Estimated completion",
  pre_breach: "Due within four hours",
  breach: "SLA overdue",
  closure_alert: "Closure alert",
  "missing proof": "Missing proof",
  dispute: "Reporter disputed completion",
  accepted: "Citizen confirmed",
};
function TechnicalDetails({
  events,
  lang,
}: {
  events: ActivityEvent[];
  lang: Locale;
}) {
  const records = events.filter((e) =>
    ["receipt", "confirmation", "status"].includes(e.kind),
  );
  if (!records.length) return null;
  return (
    <details className="records">
      <summary>
        {j(lang, "activity")} <span>{records.length}</span>
      </summary>
      <ol>
        {records.map(({ seq, kind, payload, at, trace }) => {
          const action = payload.kind ?? kind;
          const label = payload.state
            ? statusLabel(payload.state, lang)
            : milestone(
                lang,
                actionLabels[action] ??
                  action
                    .replaceAll("_", " ")
                    .replace(/^./, (letter) => letter.toUpperCase()),
              );
          const id = payload.id ?? trace;
          return (
            <li key={seq}>
              <div>
                <strong>{label}</strong>
                <time dateTime={at}>{localDate(lang, at)}</time>
              </div>
              {id && (
                <div className="recordId">
                  <span>{j(lang, payload.id ? "receiptId" : "traceId")}</span>
                  <code dir="ltr">{id}</code>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function ConversationMessage({
  event,
  lang,
  submitted,
}: {
  event: ActivityEvent;
  lang: Locale;
  submitted: boolean;
}) {
  const { kind, payload, at } = event;
  const mine = kind === "message" || payload.sender === "citizen";
  const bot = kind === "message.delta";
  const time = <time dateTime={at}>{localDate(lang, at)}</time>;
  if (
    submitted &&
    bot &&
    (payload.mode === "saved" || payload.mode === "confirmation")
  ) {
    return (
      <div className="chatMilestone">
        <Check />
        {j(lang, payload.mode === "saved" ? "draftSaved" : "caseSubmitted")}
        {time}
      </div>
    );
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={
        mine ? "mine" : bot ? "reply botBubble" : "reply officerBubble"
      }
      data-lang={payload.lang}
    >
      <div className="messageBody">
        {submitted ? (
          <div className="messageMeta">
            <strong>
              {mine
                ? j(lang, "you")
                : bot
                  ? "CivicResolve"
                  : j(lang, "officerName")}
            </strong>
            {time}
          </div>
        ) : (
          bot &&
          (() => {
            const label = modeLabel(payload.mode, lang);
            return label ? (
              <span
                className={
                  "modePill mode-" +
                  (payload.mode ?? "draft").replace(/[^a-z0-9_-]/gi, "")
                }
              >
                {label}
              </span>
            ) : null;
          })()
        )}
        <span>{payload.text}</span>
      </div>
      {bot && (
        <button
          type="button"
          className="speakBtn"
          aria-label={voiceLabel("speak", lang)}
          title={voiceLabel("speak", lang)}
          onClick={() => speakText(payload.text, payload.lang ?? lang)}
        >
          <Volume2 />
        </button>
      )}
    </motion.div>
  );
}
function DeadlineCard({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const form = useDelay(c, r);
  const [title, ...lines] = delayText(lang, r);
  if (!title) return null;
  return (
    <section
      className="notice"
      style={{
        display: "grid",
        gap: 8,
        borderInlineStart:
          "4px solid " + (r.sla?.step === "pre_breach" ? "#07837b" : "#c36a29"),
      }}
    >
      <strong role="status">{title}</strong>
      {lines.map((line) => (
        <small key={line}>{line}</small>
      ))}
      {form.edit && (
        <>
          <label>
            {j(lang, "delayReason")}
            <select
              value={form.reason ?? ""}
              onChange={(e) =>
                form.setReason(
                  delayReasons.find((reason) => reason === e.target.value),
                )
              }
            >
              <option value="">—</option>
              {delayReasons.map((reason) => (
                <option key={reason} value={reason}>
                  {j(lang, reason)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {j(lang, "delayHours")}
            <input
              type="number"
              min="1"
              max="9999"
              value={form.hours}
              onChange={(e) => form.setHours(e.target.value)}
            />
          </label>
          <button
            className="primary"
            disabled={form.disabled}
            onClick={form.submit}
          >
            {j(lang, "saveDelay")}
          </button>
        </>
      )}
      {form.approve && (
        <button
          className="primary"
          disabled={c.busy}
          onClick={() => c.slaAction(r, "administrative-review")}
        >
          {j(lang, "signReview")}
        </button>
      )}
      {form.acknowledge && (
        <button disabled={c.busy} onClick={() => c.slaAction(r, "acknowledge")}>
          {j(lang, "acknowledge")}
        </button>
      )}
    </section>
  );
}
function Receipt({
  c,
  t,
  r,
  lang,
}: {
  lang: Locale;
  c: Client;
  t: string[];
  r: Ticket;
}) {
  const [copied, copy] = useState(false);
  const proof = useProof(c, r);
  const item = c.catalog?.items.find(
    (i) => i.zone === r.zone && i.code === r.category,
  );
  return (
    <article className="receipt">
      <div className="row wrap">
        <span className="stage">{statusLabel(r.state, lang)}</span>
        <small>
          {talukaName(r.zone, lang)} · {item?.department}
        </small>
      </div>
      <h3>{item?.label || r.category}</h3>
      <div className="caseMeta">
        <button
          aria-label="Copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(r.ref);
              copy(true);
            } catch {
              c.fail(r.ref);
            }
          }}
        >
          {r.ref}
          {copied ? <Check /> : <Copy />}
        </button>
        <small>
          {j(lang, "due")} · {localDate(lang, r.deadline)}
        </small>
      </div>
      {r.sla && (
        <DeadlineCard
          key={r.ref + r.episode + r.sla.step + r.version}
          c={c}
          r={r}
          lang={lang}
        />
      )}
      {proof.loading && <p role="status">{j(lang, "loading")}</p>}
      {proof.failed && (
        <div className="row wrap" role="alert">
          {j(lang, "failed")} <button onClick={proof.retry}>{t[25]}</button>
        </div>
      )}
      {proof.photos?.after && <Comparison photos={proof.photos} lang={lang} />}
      {r.state === "RESOLVED" && (
        <div className="decision">
          <p>{j(lang, "proof")}</p>
          <div className="row wrap">
            <button
              className="secondary"
              disabled={c.busy}
              onClick={() =>
                confirm(j(lang, "reopen")) && c.action(r, "dispute")
              }
            >
              {t[40]}
            </button>
            <button
              className="primary"
              disabled={c.busy || !proof.photos || !c.online}
              onClick={() => c.action(r, "confirm-resolution")}
            >
              <Check />
              {t[11]}
            </button>
          </div>
        </div>
      )}
      <ImpactMeter lang={lang} value={r.impact} />
      {r.ai_review_required && <strong>{signalLabels(lang).review}</strong>}
      {!!r.notified_depts?.length && (
        <div className="row wrap notifiedTeams">
          {r.notified_depts.map((dept) => (
            <span className="signalChip" key={dept}>
              {dept} · {signalLabels(lang).notified}
            </span>
          ))}
        </div>
      )}
      <CasePolicy {...{ c, lang, r }} />
      <CaseThread c={c} lang={lang} r={r} role="citizen" />
      {!r.restricted && !r.hidden && (
        <Timeline
          key={r.ref}
          lang={lang}
          c={c}
          reference={r.ref}
          version={r.version}
        />
      )}

      <TechnicalDetails
        events={c.events.filter((e) => e.chat === r.chat)}
        lang={lang}
      />
    </article>
  );
}
function CaseThread({
  c,
  lang,
  r,
  role,
}: {
  c: Client;
  lang: Locale;
  r: Ticket;
  role: "citizen" | "staff";
}) {
  const tl = threadLabels[lang];
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<CaseThreadState | null>(null);
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [askContact, ask] = useState(false);
  const [revealed, setRevealed] = useState<CallbackContact | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const caseEvents = c.events.filter((e) => e.kind.startsWith("case.")).length;
  const protectedCase = !!r.hidden || !!r.restricted;
  const apply = (next: CaseThreadState) => {
    setThread(next);
    if (next.callback_state !== "shared") setRevealed(null);
  };
  async function refresh() {
    try {
      apply(await c.getThread(r.ref));
    } catch (e) {
      c.fail(e instanceof Error ? e.message : "Unavailable");
    }
  }
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    c.getThread(r.ref)
      .then((next) => {
        if (alive) apply(next);
      })
      .catch((e) => {
        if (alive) c.fail(e instanceof Error ? e.message : "Unavailable");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, r.ref, caseEvents, c.stamp]);
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);
  const quota = thread?.quota;
  const cooldownSec = quota?.cooldown_until
    ? Math.max(
        0,
        Math.ceil((new Date(quota.cooldown_until).getTime() - nowMs) / 1000),
      )
    : 0;
  const unansweredBlocked = !!quota && quota.unanswered_remaining <= 0;
  const capBlocked =
    !!quota &&
    (quota.hour_remaining <= 0 ||
      quota.day_remaining <= 0 ||
      quota.episode_remaining <= 0);
  const closed = r.state === "CLOSED";
  useEffect(() => {
    if (
      !open ||
      !c.online ||
      (revealed &&
        (revealed.expires !== thread?.callback_expires ||
          Date.parse(revealed.expires) <= nowMs))
    )
      setRevealed(null);
  }, [open, c.online, revealed, thread?.callback_expires, nowMs]);
  useEffect(() => {
    setRevealed(null);
    setContact("");
    setConsent(false);
    setReply("");
    setNote("");
    setThread(null);
  }, [r.ref]);
  const sendBlocked =
    closed || (!!quota && (cooldownSec > 0 || unansweredBlocked || capBlocked));
  const blockText =
    cooldownSec > 0
      ? `${tl.wait} ${cooldownSec}s…`
      : unansweredBlocked
        ? tl.waitingForReply
        : capBlocked
          ? tl.limitReached
          : "";
  const showAnonymous = protectedCase || (!!thread && !thread.callback_allowed);
  return (
    <div className="caseThreadWrap">
      {showAnonymous && (
        <small className="anonymousNote">
          <ShieldCheck /> {tl.anonymousOnly}
        </small>
      )}
      <details
        className="caseThread"
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary>
          <MessagesSquare />
          {tl.caseThread} ·{" "}
          {role === "citizen" ? tl.messageOfficer : tl.replyToCitizen}
        </summary>
        {loading && !thread && <p className="muted">{tl.loading}</p>}
        {thread && (
          <>
            <div className="threadList">
              {!thread.messages.length && (
                <p className="muted">{tl.noMessages}</p>
              )}
              {thread.messages.map((m) => (
                <div
                  key={m.id}
                  className={"threadMsg" + (m.mine ? " mine" : "")}
                >
                  <div className="row wrap">
                    <span className="roleBadge">{m.sender}</span>
                    <small>{new Date(m.at).toLocaleString()}</small>
                    {m.kind !== "message" && (
                      <span className="pill">{m.kind.replace(/_/g, " ")}</span>
                    )}
                  </div>
                  <p>{m.body}</p>
                  {m.audit && (
                    <small className="threadAudit">
                      {tl.auditRecorded} · {m.audit}
                    </small>
                  )}
                  <small className="mockNote">{tl.mockNotify}</small>
                </div>
              ))}
            </div>
            <div className="threadComposer">
              <label>
                {tl.reply}
                <textarea
                  aria-label={tl.reply}
                  placeholder={tl.maskingNote}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                />
              </label>
              <small>{tl.maskingNote}</small>
              {role === "citizen" && quota && (
                <small className="quotaNote" aria-live="polite">
                  {quota.unanswered_remaining} {tl.repliesLeft} ·{" "}
                  {quota.hour_remaining}/5 {tl.thisHour}
                </small>
              )}
              {sendBlocked && blockText && (
                <small className="quotaNote" aria-live="polite">
                  {blockText}
                </small>
              )}
              {!c.online && <small className="muted">{tl.offline}</small>}
              <button
                className="primary"
                disabled={
                  !c.online || c.busy || reply.trim().length < 2 || sendBlocked
                }
                onClick={() => {
                  void c.run(async () => {
                    await c.sendThreadMessage(r.ref, reply.trim());
                    setReply("");
                    await refresh();
                  });
                }}
              >
                {tl.sendMessage}
              </button>
            </div>
            {role === "citizen" && quota && (
              <div className="escalateBox">
                <button
                  disabled={!quota.can_escalate || c.busy}
                  title={
                    quota.can_escalate
                      ? tl.escalate
                      : quota.escalate_reason === "cooldown"
                        ? tl.escalateCooldown
                        : tl.escalateHint
                  }
                  onClick={() => {
                    void c.run(async () => {
                      await c.escalateCase(r.ref);
                      await refresh();
                    });
                  }}
                >
                  {tl.escalate}
                </button>
                {!quota.can_escalate && (
                  <small className="muted">
                    {quota.escalate_reason === "cooldown"
                      ? tl.escalateCooldown
                      : tl.escalateHint}
                  </small>
                )}
              </div>
            )}
            {role === "citizen" &&
              thread.callback_allowed &&
              !closed &&
              thread.callback_state === "requested" && (
                <div className="callbackBox">
                  <h4>{tl.shareContact}</h4>
                  <label>
                    {tl.contact}
                    <input
                      value={contact}
                      placeholder={tl.contactPlaceholder}
                      onChange={(e) => setContact(e.target.value)}
                    />
                  </label>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    {tl.consentShare}
                  </label>
                  {!consent && (
                    <small className="muted">{tl.consentRequired}</small>
                  )}
                  <button
                    className="primary"
                    disabled={
                      !c.online ||
                      c.busy ||
                      !consent ||
                      contact.trim().length < 7
                    }
                    onClick={() => {
                      void c.run(async () => {
                        await c.shareCallback(r.ref, contact.trim());
                        setContact("");
                        setConsent(false);
                        await refresh();
                      });
                    }}
                  >
                    {tl.shareContact}
                  </button>
                </div>
              )}
            {role === "citizen" &&
              thread.callback_allowed &&
              thread.callback_state === "shared" && (
                <div className="callbackBox">
                  <small>
                    {tl.contactShared} · {tl.expiry}
                    {thread.callback_expires
                      ? ": " +
                        new Date(thread.callback_expires).toLocaleString()
                      : ""}
                  </small>
                  <button
                    onClick={() => {
                      void c.run(async () => {
                        await c.revokeCallback(r.ref);
                        await refresh();
                      });
                    }}
                  >
                    {tl.revokeContact}
                  </button>
                </div>
              )}
            {role === "staff" && !closed && thread.callback_allowed && (
              <div className="callbackBox">
                <h4>{tl.requestCallback}</h4>
                <label>
                  {tl.callbackNote}
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button
                  disabled={!c.online || c.busy}
                  onClick={() => {
                    void c.run(async () => {
                      await c.requestCallback(r.ref, note.trim());
                      setNote("");
                      await refresh();
                    });
                  }}
                >
                  {tl.requestCallback}
                </button>
                {thread.callback_state === "shared" && (
                  <div className="callbackShared">
                    <small>
                      {tl.contactShared} · {tl.expiry}
                      {thread.callback_expires
                        ? ": " +
                          new Date(thread.callback_expires).toLocaleString()
                        : ""}
                    </small>
                    <button
                      disabled={!c.online || c.busy}
                      onClick={() => ask(true)}
                    >
                      {tl.viewContact}
                    </button>
                    {askContact && (
                      <Drawer
                        lang={lang}
                        title={tl.viewContact}
                        close={() => ask(false)}
                      >
                        <p>{tl.accessConfirm}</p>
                        <button
                          className="primary"
                          onClick={() => {
                            ask(false);
                            void c.run(async () =>
                              setRevealed(await c.viewCallback(r.ref)),
                            );
                          }}
                        >
                          {tl.viewContact}
                        </button>
                      </Drawer>
                    )}
                    {revealed && (
                      <div className="callbackReveal">
                        <strong>
                          {tl.contact}: {revealed.contact}
                        </strong>
                        <small>
                          {tl.verifiedConsent} · {tl.consentedAt}:{" "}
                          {new Date(revealed.consented_at).toLocaleString()}
                        </small>
                        <small>
                          {tl.expires}:{" "}
                          {new Date(revealed.expires).toLocaleString()}
                        </small>
                        <small>{tl.accessAudit}</small>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </details>
    </div>
  );
}
function Correction({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const k = intakeLabelSet(lang);
  const [code, set] = useState("");
  if (r.restricted) return null;
  return (
    <details>
      <summary>{k.correction}</summary>
      <select
        aria-label={k.category}
        value={code}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">{k.category}</option>
        {c.catalog?.items
          .filter((i) => i.zone === r.zone && i.code !== r.category)
          .map((i) => (
            <option key={i.code} value={i.code}>
              {i.label}
            </option>
          ))}
      </select>
      <button
        disabled={!code}
        onClick={() => {
          if (confirm(k.correctionHint))
            void c.run(async () => {
              await c.request("officer/" + r.ref + "/correction", {
                category: code,
                consent: true,
                version: r.version,
                operation: uuid(),
                confirm: true,
              });
              set("");
              await c.refresh();
            });
        }}
      >
        {k.accept}
      </button>
    </details>
  );
}
function Staff({ c, t, lang }: { c: Client; t: string[]; lang: Locale }) {
  const k = intakeLabelSet(lang);
  const admin = c.auth?.role === "admin";
  const board = useAdminWorkspace(c);
  const [reveal, setReveal] = useState<{ ref: string; body: string }>();
  const [groups, group] = useState<
    { category: string; zone: string; incidents: number }[]
  >([]);
  useEffect(() => {
    if (c.auth?.role !== "supervisor") {
      group([]);
      return;
    }
    let alive = true;
    void c
      .request<{ category: string; zone: string; incidents: number }[]>(
        "supervisor/incidents",
      )
      .then((rows) => {
        if (alive) group(rows);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [c.auth?.role, c.stamp]);
  if (c.auth?.role === "local_leader")
    return (
      <div className="scroll">
        <div className="content">
          <Community c={c} lang={lang} />
        </div>
      </div>
    );
  return (
    <OfficerMap
      key={c.auth?.account}
      c={c}
      lang={lang}
      scope={board.scope}
      header={admin ? <AdminSummary board={board} lang={lang} /> : undefined}
      tools={
        <>
          <Community c={c} lang={lang} />
          {["officer", "supervisor"].includes(c.auth?.role ?? "") && (
            <AreaUpdates c={c} t={t} lang={lang} />
          )}
          {groups.map((r) => (
            <p key={`${r.zone}:${r.category}`}>
              {zoneText(r.zone, lang)} · {categoryText(r.category, lang)} ·{" "}
              {r.incidents} {k.incidents}
            </p>
          ))}
        </>
      }
    >
      {(r) => (
        <article className="staffCase" key={r.ref}>
          <ImpactMeter lang={lang} value={r.impact} />
          {r.ai_review_required && (
            <strong role="status">{signalLabels(lang).review}</strong>
          )}
          <div className="row wrap">
            <span className="stage">{statusLabel(r.state, lang)}</span>
            <small>
              {zoneText(r.zone, lang)} · {categoryText(r.category, lang)} ·{" "}
              {urgencyText(r.urgency ?? "unknown", lang)}
              {r.department ? " · " + r.department : ""}
            </small>
          </div>
          {r.sla && (
            <DeadlineCard
              key={r.ref + r.episode + r.sla.step + r.version}
              c={c}
              r={r}
              lang={lang}
            />
          )}
          {r.oversight ? (
            <>
              <small>
                {j(lang, "due")} · {localDate(lang, r.deadline)}
              </small>
              <CasePolicy {...{ c, lang, r }} />
            </>
          ) : (
            <>
              <h2>{r.description}</h2>
              {admin && <TransferPanel board={board} lang={lang} c={c} r={r} />}
              <CaseLocation c={c} r={r} lang={lang} />
              <div className="row wrap facts">
                <b>
                  {r.supporters ?? 1}{" "}
                  {j(lang, (r.supporters ?? 1) === 1 ? "report" : "reports")}
                </b>
                <span>
                  {j(lang, "priority")} {r.priority ?? j(lang, "pending")}
                </span>
                {!["RESOLVED", "CLOSED"].includes(r.state) && (
                  <span
                    className={
                      Date.parse(r.deadline) < Date.now() ? "late" : ""
                    }
                  >
                    {j(
                      lang,
                      Date.parse(r.deadline) < Date.now() ? "overdue" : "due",
                    )}{" "}
                    · {localDate(lang, r.deadline)}
                  </span>
                )}
              </div>
              {r.state === "REOPENED" && r.closure_alert && (
                <p role="alert">{statusLabel(r.state, lang)}</p>
              )}
              <h3>{k.actions}</h3>{" "}
              {["HUMAN_REVIEW", "ASSIGNED", "REOPENED"].includes(r.state) && (
                <button
                  className="primary"
                  onClick={() => c.action(r, "review")}
                >
                  {j(lang, "start")}
                </button>
              )}
              {r.state === "RESOLVED" && (
                <details>
                  <summary>{k.withdraw}</summary>
                  <p>{k.withdrawHint}</p>
                  <button
                    onClick={() => c.action(r, "reopen")}
                    disabled={c.busy}
                  >
                    {k.withdraw}
                  </button>
                </details>
              )}
              {r.state === "IN_PROGRESS" &&
                !r.sla?.needs_update &&
                !r.sla?.needs_review &&
                r.evidence_mode !== "officer_note" && (
                  <Finish c={c} r={r} lang={lang} />
                )}
              <details>
                <summary>{k.evidence}</summary>
                <StaffProof c={c} r={r}>
                  {(photos) => <Comparison photos={photos} lang={lang} />}
                </StaffProof>
                <p>{reviewNotes(r, lang)}</p>
                <small>{r.trace}</small>
                <p>{r.evidence?.join(" · ")}</p>
                <Evidence c={c} r={r} lang={lang} />
              </details>
              {!admin && <Correction c={c} r={r} lang={lang} />}
              {r.unmask && (
                <button
                  onClick={() =>
                    c.run(async () => {
                      const details = await c.request<
                        Record<string, [string, number]>
                      >("officer/" + r.ref + "/unmask", {});
                      setReveal({
                        ref: r.ref,
                        body: Object.entries(details)
                          .map(([tag, value]) => tag + ": " + value[0])
                          .join("\n"),
                      });
                    })
                  }
                >
                  {t[33]}
                </button>
              )}
              {reveal?.ref === r.ref && (
                <Drawer
                  lang={lang}
                  title={t[33]}
                  close={() => setReveal(undefined)}
                >
                  <pre>{reveal.body}</pre>
                </Drawer>
              )}
              <Passport c={c} r={r} lang={lang} />
              <CasePolicy {...{ c, lang, r }} />
              <CaseThread c={c} lang={lang} r={r} role="staff" />
              {r.duplicate && !r.incident && r.state === "HUMAN_REVIEW" && (
                <button onClick={() => c.action(r, "link")}>
                  {j(lang, "approveGroup")} · {r.duplicate.score}
                </button>
              )}
            </>
          )}
        </article>
      )}
    </OfficerMap>
  );
}
function Evidence({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const [photos, set] = useState<StaffPhoto[]>();
  return photos ? (
    photos.length ? (
      photos.map((p) => (
        <div key={p.id}>
          <img
            src={"data:image/jpeg;base64," + p.jpeg}
            alt={j(lang, "before")}
          />
          <ScanBadge lang={lang} value={p.ai_check} />
          {p.ocr && <small>{p.ocr}</small>}
          {p.hazard_flags?.map((flag) => (
            <span className="badge" key={flag}>
              {flag.replaceAll("_", " ")}
            </span>
          ))}
        </div>
      ))
    ) : (
      j(lang, "absent")
    )
  ) : (
    <button
      onClick={() =>
        c.run(async () =>
          set(await c.request("officer/" + r.ref + "/evidence")),
        )
      }
    >
      {intakeLabelSet(lang).evidencePhotos}
    </button>
  );
}
function Composer({
  c,
  t,
  snow,
  lang,
  onAnalyzed,
}: {
  c: Client;
  t: string[];
  snow: boolean;
  lang: Locale;
  onAnalyzed?: (result: AnalyzedPhoto) => void;
}) {
  const [rec, set] = useState<MediaRecorder>(),
    [level, meter] = useState(0),
    [photo, preview] = useState<File>(),
    [url, src] = useState("");
  const cancel = useRef(false);
  const [uploadId, setUploadId] = useState<{ id: string; chat: string }>();
  const [consentOpen, setConsentOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [analysis, setAnalysis] = useState<{
    status: "idle" | "analyzing" | "failed" | "done";
    upload?: { id: string; chat: string };
  }>({ status: "idle" });
  const k = intakeLabelSet(lang);
  const screening = useScan(c, lang, photo);
  const visionOn = c.online && !!c.models && c.models.vision_active !== "off";

  useEffect(() => {
    setPhotoState();
  }, [c.chat]);
  function setPhotoState() {
    preview(undefined);
    setUploadId(undefined);
    setConsentOpen(false);
    setConsent(false);
    setAnalysis({ status: "idle" });
  }
  useEffect(() => {
    if (!photo) return;
    const u = URL.createObjectURL(photo);
    src(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  useEffect(
    () => () => {
      if (rec?.state === "recording") {
        cancel.current = true;
        rec.stop();
      }
    },
    [rec],
  );
  async function mic() {
    if (rec) {
      rec.stop();
      return;
    }
    if (!confirm(t[19] + " · 60s?")) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext(),
      analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const m = new MediaRecorder(stream, { mimeType: "audio/webm" });
    const buffer = new Uint8Array(analyser.frequencyBinCount);
    const check = setInterval(() => {
      analyser.getByteFrequencyData(buffer);
      meter(Math.max(...buffer));
    }, 100);
    const stop = setTimeout(() => {
      if (m.state === "recording") m.stop();
    }, 59000);
    cancel.current = false;
    m.ondataavailable = async (e) => {
      if (cancel.current) return;
      if (c.online)
        await c.voice(new File([e.data], "audio.webm", { type: "audio/webm" }));
      else if (c.secure && confirm("Save protected audio for later?")) {
        const reader = new FileReader();
        reader.onload = () =>
          c.storeAudio({
            base64: String(reader.result).split(",")[1],
            mime: "audio/webm",
          });
        reader.readAsDataURL(e.data);
      } else c.fail(t[27]);
    };
    m.onstop = () => {
      clearTimeout(stop);
      clearInterval(check);
      stream.getTracks().forEach((s) => s.stop());
      void ctx.close();
      set(undefined);
    };
    m.start();
    set(m);
  }
  async function uploadPhoto() {
    if (!photo) return uploadId;
    if (
      photo.size <= 0 ||
      photo.size > 5000000 ||
      !["image/jpeg", "image/png"].includes(photo.type)
    )
      throw Error("JPEG / PNG · 5 MB");
    const bytes = await photo.arrayBuffer();
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
    const raw = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(Error("Could not read this photo"));
      reader.readAsDataURL(photo);
    });
    const done = await c.upload(raw, hash, photo.type, photo.size, lang);
    c.setThumbnail({
      id: done.id,
      uri: "data:" + photo.type + ";base64," + raw,
    });
    setUploadId(done);
    preview(undefined);
    setConsentOpen(false);
    setConsent(false);
    return done;
  }
  async function analyzeUploaded(upload: { id: string; chat: string }) {
    setAnalysis({ status: "analyzing", upload });
    try {
      const result = await c.analyzePhoto(upload.chat, upload.id);
      if (result.provider === "off") {
        setAnalysis({ status: "idle", upload });
        c.fail(k.photoPrivateOff);
        return;
      }
      if (result.suggestion) {
        c.setVision({
          chat: upload.chat,
          upload: upload.id,
          provider: result.provider,
          model: result.model,
          suggestion: result.suggestion,
        });
      }
      await c.refresh();
      await c.sync();
      onAnalyzed?.(result);
      setAnalysis({ status: "done", upload });
      setUploadId(undefined);
    } catch (e) {
      setAnalysis({ status: "failed", upload });
      throw e;
    }
  }
  async function attach(mode: "private" | "analyze") {
    const done = photo ? await uploadPhoto() : uploadId;
    if (!done) throw Error("Choose a photo first");
    if (mode === "analyze") await analyzeUploaded(done);
  }
  return (
    <footer>
      <div className="composer">
        {snow && <Snow />}
        {photo && (
          <div className="photoPanel">
            {screening.badge}
            <div className="row wrap">
              <img width="90" src={url} alt="Selected evidence preview" />
              <button
                className="primary"
                disabled={screening.disabled || c.busy}
                onClick={() => c.run(() => attach("private"))}
              >
                {screening.warning
                  ? signalLabels(lang).submitReview
                  : k.photoPrivate}
              </button>
              {visionOn && !screening.warning && !screening.disabled && (
                <button
                  type="button"
                  className="secondary"
                  disabled={!c.online || c.busy}
                  onClick={() => {
                    setConsent(false);
                    setConsentOpen(true);
                  }}
                >
                  <Sparkles />
                  {k.photoAnalyze}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  preview(undefined);
                  setConsentOpen(false);
                }}
              >
                {t[15]}
              </button>
            </div>
            <small className="muted">{k.photoGpsNote}</small>
            {!visionOn && c.models && (
              <small className="muted">
                {c.models.photo_attempts_remaining === 0
                  ? j(lang, "photoLimit")
                  : k.photoPrivateOff}
              </small>
            )}
          </div>
        )}
        {consentOpen && (photo || uploadId) && (
          <div
            className="photoConsent"
            role="dialog"
            aria-label={k.photoConsentTitle}
          >
            <b>{k.photoConsentTitle}</b>
            <p>{k.photoConsentBody}</p>
            <label className="row">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {k.photoConsentCheck}
            </label>
            <div className="row wrap">
              <button
                className="primary"
                disabled={!consent || !c.online || c.busy}
                onClick={() =>
                  c.run(async () => {
                    setConsentOpen(false);
                    setConsent(false);
                    await attach("analyze");
                  })
                }
              >
                {k.photoAnalyze}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConsentOpen(false);
                  setConsent(false);
                }}
              >
                {t[15]}
              </button>
            </div>
          </div>
        )}
        {analysis.status === "analyzing" && (
          <small role="status">{k.photoAnalyzing}</small>
        )}
        {analysis.status === "failed" &&
          analysis.upload &&
          c.models?.photo_attempts_remaining !== 0 && (
            <div className="analysisError" role="alert">
              <TriangleAlert />
              <span>{k.photoFailed}</span>
              <button
                type="button"
                disabled={c.busy}
                onClick={() => c.run(() => analyzeUploaded(analysis.upload!))}
              >
                {k.retry}
              </button>
            </div>
          )}
        {c.audio && (
          <button
            onClick={() =>
              c.voice(
                new File(
                  [
                    Uint8Array.from(atob(c.audio!.base64), (x) =>
                      x.charCodeAt(0),
                    ),
                  ],
                  "voice.webm",
                  { type: c.audio!.mime },
                ),
              )
            }
          >
            Transcribe saved recording
          </button>
        )}
        {visionOn &&
          uploadId &&
          uploadId.chat === c.chat &&
          !c.ticket &&
          !consentOpen &&
          analysis.status !== "failed" &&
          analysis.status !== "analyzing" && (
            <button
              type="button"
              disabled={!c.online || c.busy}
              onClick={() => {
                setConsent(false);
                setConsentOpen(true);
              }}
            >
              {k.photoAnalyze}
            </button>
          )}
        <textarea
          id="composer"
          rows={2}
          aria-label={t[9]}
          placeholder={j(lang, "message")}
          value={c.text}
          onChange={(e) => c.type(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (c.text.trim() && !c.busy) void c.send();
            }
          }}
        />
        <div className="row composerTools">
          <button
            title={t[20]}
            aria-label={t[20]}
            disabled={!c.online}
            onClick={() => document.getElementById("file")?.click()}
          >
            <ImagePlus />
            <span className="mediaLabel">{j(lang, "photo")}</span>
          </button>
          <input
            hidden
            id="file"
            type="file"
            accept="image/jpeg,image/png"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (
                !["image/jpeg", "image/png"].includes(file.type) ||
                file.size <= 0 ||
                file.size > 5000000
              ) {
                c.fail("JPEG / PNG · 5 MB");
                return;
              }
              setAnalysis({ status: "idle" });
              preview(file);
            }}
          />
          {rec && (
            <>
              <meter max={255} value={level} />
              <button
                onClick={() => {
                  cancel.current = true;
                  rec.stop();
                }}
              >
                {t[15]}
              </button>
            </>
          )}
          <button
            title={rec ? t[29] : t[19]}
            aria-label={rec ? t[29] : t[19]}
            onClick={() => c.run(mic)}
          >
            {rec ? <Square /> : <Mic />}
            <span className="mediaLabel">{rec ? t[29] : j(lang, "voice")}</span>
          </button>
          <button
            title={t[1]}
            className="primary send"
            aria-label={t[1]}
            disabled={!c.text.trim() || c.busy}
            onClick={c.send}
          >
            <ArrowUp />
          </button>
        </div>
      </div>
      <small className="note">
        <span className="cacheLabel">
          {j(lang, c.secure ? "secure" : "local")} ·{" "}
        </span>
        {c.online
          ? j(lang, "demo")
          : t[18] + " · " + new Date(c.stamp).toLocaleString()}
      </small>
    </footer>
  );
}
function localAdvisory(a: RegionalAdvisory, lang: Locale) {
  const tr = a.translations?.[lang];
  return { title: tr?.title || a.title, body: tr?.body || a.body };
}
function duration(ms: number, lang: Locale) {
  const totalH = Math.floor(ms / 3600000);
  const d = Math.floor(totalH / 24);
  const h = totalH % 24;
  const m = Math.floor((ms % 3600000) / 60000);
  if (lang === "en") return d ? `${d}d ${h}h` : `${h}h ${m}m`;
  return d ? `${d}दि ${h}तास` : `${h}तास ${m}मि`;
}
function etaStatus(a: RegionalAdvisory, t: string[], lang: Locale) {
  if (a.status === "RESOLVED" || a.eta_state === "RESOLVED") return t[38];
  if (a.status === "CANCELLED") return "—";
  if (a.eta_state === "UNKNOWN" || !a.estimated_completion_at)
    return `${t[59]} —`;
  const ms = new Date(a.estimated_completion_at).getTime() - Date.now();
  if (a.eta_state === "OVERDUE" || ms < 0)
    return (
      t[37] + (lang === "en" ? " by " : " ") + duration(Math.abs(ms), lang)
    );
  return (
    t[36] + " · " + (lang === "en" ? "Est. done in " : "") + duration(ms, lang)
  );
}
function AdvisoryCard({
  c,
  t,
  lang,
  zone,
  a,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  zone: string;
  a: RegionalAdvisory;
}) {
  const [openVerify, setOpen] = useState(false);
  const local = localAdvisory(a, lang);
  return (
    <article className="advisory">
      <div className="row wrap">
        <span className={"pill sev-" + a.severity.toLowerCase()}>
          {a.severity}
        </span>
        <span className="pill">{a.status}</span>
        <span
          className={
            "pill " +
            (a.eta_state === "RESOLVED"
              ? "ok"
              : a.eta_state === "OVERDUE"
                ? "bad"
                : "")
          }
        >
          {etaStatus(a, t, lang)}
        </span>
      </div>
      <h4>{local.title}</h4>
      <p>{local.body}</p>
      {a.estimated_completion_at && (
        <small>
          {t[59]}: {new Date(a.estimated_completion_at).toLocaleString()}
        </small>
      )}
      {a.verified && (
        <div>
          <button
            className="verified"
            aria-expanded={openVerify}
            onClick={() => setOpen(!openVerify)}
          >
            <ShieldCheck /> {t[39]}: {a.verified_label}
          </button>
          {openVerify && (
            <small className="audit">
              {a.verified_by_role} · {a.verified_by_dept} · UTC{" "}
              {a.verified_at ? new Date(a.verified_at).toISOString() : ""} ·{" "}
              {a.verified_at ? new Date(a.verified_at).toLocaleString() : ""} ·
              audit {a.audit_ref} · v{a.version}
            </small>
          )}
        </div>
      )}
      {c.auth?.role === "citizen" ? (
        <div className="row wrap">
          <button
            aria-pressed={a.my_vote === "STILL_ACTIVE"}
            disabled={!c.online || c.busy}
            onClick={() => c.voteAdvisory(zone, a.id, "STILL_ACTIVE")}
          >
            {t[40]} ({a.confirm_active_count})
          </button>
          <button
            aria-pressed={a.my_vote === "FIXED_CONFIRMED"}
            disabled={!c.online || c.busy}
            onClick={() => c.voteAdvisory(zone, a.id, "FIXED_CONFIRMED")}
          >
            {t[41]} ({a.confirm_fixed_count})
          </button>
        </div>
      ) : (
        <div className="row wrap">
          <small className="muted">
            {t[40]} ({a.confirm_active_count}) · {t[41]} (
            {a.confirm_fixed_count})
          </small>
        </div>
      )}
    </article>
  );
}
function RegionPanel({
  c,
  t,
  lang,
  zone,
  onAsk,
  onReport,
  canReport,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  zone: string;
  onAsk: (z: string) => void;
  onReport: (z: string) => void;
  canReport: boolean;
}) {
  const detail = c.region && c.region.zone === zone ? c.region : null;
  const name = talukaName(zone, lang);
  const visibleCases = c.cases.filter(
    (r) => !r.hidden && !r.restricted && r.zone === zone,
  );
  const synced =
    c.regionsAt ||
    (detail?.last_sync ? new Date(detail.last_sync).getTime() : 0);
  return (
    <aside className="regionPanel scroll" aria-label={t[35]}>
      <div className="row">
        <h3>{name}</h3>
        <span className="pill">{t[58]}</span>
      </div>
      <small>
        {t[57]}: {synced ? new Date(synced).toLocaleString() : "—"}
        {detail?.offline ? " · " + t[44] : ""}
      </small>
      {visibleCases.length > 0 && (
        <details className="personalCases" open>
          <summary>
            {j(lang, "scopedReports")} · {visibleCases.length}
          </summary>
          {visibleCases.map((r) => (
            <div key={r.ref}>
              <strong>{categoryText(r.category, lang)}</strong>
              <small>
                {r.ref} · {statusLabel(r.state, lang)} ·{" "}
                {coordinates(r)
                  ? r.location?.precision === "snapped"
                    ? j(lang, "approximate")
                    : intakeLabelSet(lang).pinned
                  : intakeLabelSet(lang).unpinned}
              </small>
            </div>
          ))}
        </details>
      )}
      {detail ? (
        <>
          <section>
            <h4>
              {t[35]} ({detail.advisories.length})
            </h4>
            {detail.advisories.length ? (
              detail.advisories.map((a) => (
                <AdvisoryCard
                  key={a.id}
                  c={c}
                  t={t}
                  lang={lang}
                  zone={zone}
                  a={a}
                />
              ))
            ) : (
              <p className="muted">{t[47]}</p>
            )}
          </section>
          <section>
            <h4>{t[48]}</h4>
            {detail.clusters.length ? (
              detail.clusters.map((cl) => (
                <div key={cl.category} className="cluster">
                  <div className="row">
                    <strong>{cl.label}</strong>
                    <span>{cl.count}</span>
                  </div>
                  <small>
                    {statusLabel(cl.status_summary, lang)} · {t[59]}{" "}
                    {cl.earliest_demo_sla
                      ? new Date(cl.earliest_demo_sla).toLocaleString()
                      : "—"}
                    {cl.latest_demo_sla &&
                    cl.latest_demo_sla !== cl.earliest_demo_sla
                      ? " – " + new Date(cl.latest_demo_sla).toLocaleString()
                      : ""}
                  </small>
                </div>
              ))
            ) : (
              <p className="muted">{t[60]}</p>
            )}
            {detail.suppressed_below_k && detail.clusters.length > 0 && (
              <small className="muted">{t[60]}</small>
            )}
          </section>
          {canReport && (
            <div className="row wrap">
              <button className="primary" onClick={() => onReport(zone)}>
                {t[50]} {name}
              </button>
              <button onClick={() => onAsk(zone)}>
                {t[49]} {name}
              </button>
            </div>
          )}
          <NewsStrip c={c} lang={lang} zone={detail.zone} />
          <AreaChart detail={detail} lang={lang} />
        </>
      ) : (
        <p className="muted">…</p>
      )}
    </aside>
  );
}
type MapFilter = "all" | "delayed" | "verified";
function MapView({
  c,
  t,
  lang,
  zone,
  setZone,
  onAsk,
  onReport,
  canReport,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  zone: string;
  setZone: (z: string) => void;
  onAsk: (z: string) => void;
  onReport: (z: string) => void;
  canReport: boolean;
}) {
  const [explore, setExplore] = useState(false);
  const [report, setReport] = useState("");
  const scoped = c.cases.filter((r) => !r.restricted && !r.hidden);
  const selectedReport = scoped.find((r) => r.ref === report);
  const pins = areaMarkers(scoped, lang);
  const [heat, showHeat] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [zoom, setZoom] = useState(1);
  const copy = mapCopy[lang];
  const [center, pan] = useState<[number, number]>();
  useEffect(() => pan(undefined), [zone]);
  const { viewBox, markers, frame } = mapFrame(zone, zoom, center);
  const directions = pinControls(frame, lang, null).filter((a) =>
    ["←", "→", "↑", "↓"].includes(a.icon),
  );
  function resetMap() {
    pan(undefined);
    setZoom(1);
  }

  const town = nandedTalukas.find((t) => t.zone === zone);
  const [filter, setFilter] = useState<MapFilter>("all");
  useEffect(() => {
    void c.loadRegions();
  }, []);
  useEffect(() => {
    if (zone) void c.loadRegion(zone);
  }, [zone]);
  const summary = (z: string) =>
    c.regions.find((r: RegionSummary) => r.zone === z);
  const [service, setService] = useState("");
  const categories = new Set(c.regions.flatMap((row) => row.categories ?? []));
  const options = new Map(
    c.catalog?.items
      .filter((item) => categories.has(item.code))
      .map((item) => [item.code, item.label]),
  );
  const shown = (row?: RegionSummary) => {
    if (!row) return !service && filter === "all";
    if (service && !row.categories?.includes(service)) return false;
    return (
      filter === "all" ||
      (filter === "delayed"
        ? row.overdue_advisories > 0
        : row.verified_advisories > 0)
    );
  };
  const filters: [MapFilter, string][] = [
    ["all", t[54]],
    ["delayed", t[37]],
    ["verified", t[53]],
  ];
  return (
    <div className="scroll flow">
      <div className="mapWrap">
        <div className="row wrap filters" role="group" aria-label={t[52]}>
          <button
            aria-pressed={heat}
            className={heat ? "primary" : ""}
            onClick={() => showHeat(!heat)}
          >
            {j(lang, "radar")}
          </button>
          {heat && (
            <div className="notice forecast">
              <b>{radarText(c, zone, lang)}</b>
              <div className="row wrap legend">
                {legend.map((item) => (
                  <small key={item.key}>
                    <i style={{ backgroundColor: item.color }} />
                    {j(lang, item.key)}
                  </small>
                ))}
              </div>
            </div>
          )}
          {filters.map(([key, label]) => (
            <button
              key={key}
              className={filter === key ? "primary" : ""}
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                if (key === "all") setService("");
              }}
            >
              {label}
            </button>
          ))}
          {options.size > 0 && (
            <select
              aria-label={t[6]}
              value={service}
              onChange={(e) => setService(e.target.value)}
            >
              <option value="">{t[6]}</option>
              {Array.from(options, ([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label={t[52]}
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          >
            <option value="">{t[52]}</option>
            {nandedTalukas.map((tk) => (
              <option key={tk.zone} value={tk.zone}>
                {tk.names[lang]}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={() => {
            setReport("");
            setExplore(true);
          }}
        >
          <MapPinned />
          {intakeLabelSet(lang).openMap} · {intakeLabelSet(lang).useGps}
        </button>
        {explore && (
          <Drawer lang={lang} title={t[52]} close={() => setExplore(false)}>
            <CivicMap
              lang={lang}
              online={c.online}
              area={town}
              selected={report}
              markers={pins}
              onOpen={(id) => {
                if (scoped.some((r) => r.ref === id)) {
                  setReport(id);
                  return;
                }
                setZone(id);
                setExplore(false);
              }}
            />
            <div className="scopeKey">
              <strong>
                {j(lang, "scopedReports")} · {scoped.length}
              </strong>
              <span>
                {intakeLabelSet(lang).unpinned} ·{" "}
                {scoped.filter((r) => !coordinates(r)).length}
              </span>
            </div>
            {selectedReport && (
              <p className="notice" role="status">
                {pins.find((p) => p.id === report)?.label}
              </p>
            )}
          </Drawer>
        )}
        <div className="mapGrid">
          <div className="mapBox">
            <div className="row mapTools">
              <div className="row layers">
                {[true, false].map((sat, i) => (
                  <button
                    key={i}
                    aria-pressed={sat === satellite}
                    onClick={() => {
                      setSatellite(sat);
                      if (sat) setZoom(Math.min(zoom, 8));
                    }}
                  >
                    {copy[i]}
                  </button>
                ))}
              </div>
              <div className="grow" />
              <button
                aria-label={copy[4]}
                disabled={zoom === 1}
                onClick={() => (zoom === 2 ? resetMap() : setZoom(zoom / 2))}
              >
                <Minus />
              </button>
              <button
                aria-label={copy[3]}
                disabled={zoom >= (satellite ? 8 : 512)}
                onClick={() => setZoom(zoom * 2)}
              >
                <Plus />
              </button>
              <button aria-label={copy[5]} onClick={resetMap}>
                <Maximize />
              </button>
            </div>
            <svg
              viewBox={viewBox}
              className={"talukaMap" + (satellite ? " satellite" : "")}
              role="group"
              aria-label={t[52]}
            >
              {satellite && (
                <image
                  href={
                    new URL(
                      "../../../packages/design/nanded.jpg",
                      import.meta.url,
                    ).href
                  }
                  width="1000"
                  height="1000"
                />
              )}
              {nandedTalukas.map((tk) => (
                <path
                  key={tk.zone}
                  d={tk.path}
                  style={
                    heat
                      ? {
                          fill: radarColor(risk(summary(tk.zone))),
                          fillOpacity: 0.73,
                        }
                      : undefined
                  }
                  className={"boundary" + (zone === tk.zone ? " chosen" : "")}
                  onClick={() => setZone(tk.zone)}
                />
              ))}
              {!satellite && <StreetLayer frame={frame} lang={lang} px={570} />}
              {markers.map((tk) => {
                const s = summary(tk.zone);
                const active = s?.active_advisories ?? 0;
                const selected = zone === tk.zone;
                const [lx, ly] = tk.label;
                const name = tk.names[lang];
                return (
                  <g
                    key={tk.zone}
                    transform={tk.transform}
                    className={
                      "taluka" +
                      (!shown(s) ? " dim" : "") +
                      (selected ? " chosen" : "")
                    }
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected}
                    aria-label={`${name}: ${active} ${t[35]}, ${s?.verified_advisories ?? 0} ${t[39]}`}
                    onClick={() => setZone(tk.zone)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setZone(tk.zone);
                      }
                    }}
                  >
                    <title>
                      {name} · {tk.lat.toFixed(3)}° N {tk.lon.toFixed(3)}° E
                    </title>
                    <line x1={tk.x} y1={tk.y - 12} x2={lx} y2={ly - 5} />
                    <g transform={`translate(${tk.x} ${tk.y})`}>
                      <path
                        className={
                          "pin" +
                          (active
                            ? " sev-" +
                              (s?.top_severity ?? "info").toLowerCase()
                            : "") +
                          ((s?.overdue_advisories ?? 0) > 0 ? " overdue" : "")
                        }
                        d={pinPath}
                      />
                      {active ? (
                        <text className="badge" y="-25" textAnchor="middle">
                          {active}
                        </text>
                      ) : (
                        <circle cy="-32" r="7" fill="white" />
                      )}
                      {(s?.verified_advisories ?? 0) > 0 && (
                        <circle
                          cy="-46"
                          cx="14"
                          r="7"
                          fill="#52eeae"
                          stroke="#143033"
                          strokeWidth="2"
                        />
                      )}
                    </g>
                    <text
                      className="taluka-label"
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                    >
                      {name}
                    </text>
                  </g>
                );
              })}
            </svg>
            {!!directions.length && (
              <div className="row" style={{ justifyContent: "center" }}>
                {directions.map(({ icon, label, next }) => (
                  <button
                    key={icon}
                    aria-label={label}
                    onClick={() =>
                      pan([next.left + next.size / 2, next.top + next.size / 2])
                    }
                  >
                    {icon}
                  </button>
                ))}
              </div>
            )}
            <div className="mapCaption">
              <strong>
                {town
                  ? `${town.names[lang]} · ${town.lat.toFixed(3)}° N ${town.lon.toFixed(3)}° E`
                  : copy[6]}
              </strong>
              <small>
                {copy[2]} · {t[58]}
              </small>
              <small>
                {satellite
                  ? "NASA Terra MODIS · 2025-01-20 · "
                  : attribution + " · "}
                GeoNames · geoBoundaries / LGD
              </small>
            </div>
          </div>
          {zone ? (
            <RegionPanel
              c={c}
              t={t}
              lang={lang}
              zone={zone}
              onAsk={onAsk}
              onReport={onReport}
              canReport={canReport}
            />
          ) : (
            <aside className="regionPanel">
              <h3>{t[52]}</h3>
              <p className="muted">{t[35]}</p>
              <p className="muted">{copy[6]}</p>
              <small>{t[60]}</small>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
function RegionStatusCard({
  t,
  lang,
  payload,
  onMap,
  onReport,
}: {
  t: string[];
  lang: Locale;
  payload: ActivityEvent["payload"];
  onMap: (z: string) => void;
  onReport: (z: string) => void;
}) {
  const zone = payload.zone ?? "";
  if (!zone) return null;
  const advs = payload.advisories ?? [];
  return (
    <article className="regionCard">
      <small>
        <Waypoints /> {t[35]} · {t[58]}
      </small>
      <h4>{talukaName(zone, lang)}</h4>
      <p>
        {t[35]}: {advs.length} · {t[39]}: {payload.verified_count ?? 0}
      </p>
      {payload.eta && (
        <small>
          {t[59]}: {new Date(payload.eta).toLocaleString()}
        </small>
      )}
      {advs.slice(0, 2).map((a: RegionalAdvisory) => (
        <small key={a.id}>
          {localAdvisory(a, lang).title} · {a.status} · {etaStatus(a, t, lang)}
        </small>
      ))}
      <div className="row wrap">
        <button className="primary" onClick={() => onMap(zone)}>
          {t[61]} · {talukaName(zone, lang)}
        </button>
        <button onClick={() => onReport(zone)}>{t[50]}</button>
      </div>
    </article>
  );
}
function AreaUpdates({ c, t, lang }: { c: Client; t: string[]; lang: Locale }) {
  const [zone, setZone] = useState(c.auth?.zone ?? "");
  const [titleEn, setTitleEn] = useState("");
  const [titleMr, setTitleMr] = useState("");
  const [titleHi, setTitleHi] = useState("");
  const [bodyEn, setBodyEn] = useState("");
  const [bodyMr, setBodyMr] = useState("");
  const [bodyHi, setBodyHi] = useState("");
  const [severity, setSeverity] = useState("INFO");
  const [status, setStatus] = useState("SCHEDULED");
  const [category, setCategory] = useState("");
  const [incidentId, setIncidentId] = useState("");
  const [etaAt, setEtaAt] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [selId, setSelId] = useState("");
  const [vStatus, setVStatus] = useState("");
  const [vEta, setVEta] = useState("");
  const [vNoteEn, setVNoteEn] = useState("");
  const [vNoteMr, setVNoteMr] = useState("");
  const [vNoteHi, setVNoteHi] = useState("");
  const [vConfirm, setVConfirm] = useState(false);
  useEffect(() => {
    void c.loadRegions();
  }, []);
  useEffect(() => {
    if (zone) void c.loadRegion(zone);
  }, [zone]);
  const zones = c.regions.length
    ? c.regions.map((r: RegionSummary) => r.zone)
    : zone
      ? [zone]
      : [];
  const items = (c.catalog?.items ?? []).filter(
    (i) => i.zone === zone && i.department === c.auth?.dept,
  );
  const detail = c.region && c.region.zone === zone ? c.region : null;
  const selected = detail?.advisories.find((a) => a.id === selId);
  const forecast = c.regions.find((r) => r.zone === zone)?.staff_radar;
  async function publish() {
    if (!zone || !confirmPublish || !titleEn.trim() || !bodyEn.trim()) return;
    const saved = await c.publishAdvisory(zone, {
      title_en: titleEn,
      title_mr: titleMr,
      title_hi: titleHi,
      body_en: bodyEn,
      body_mr: bodyMr,
      body_hi: bodyHi,
      severity,
      status,
      category: category || null,
      incident_id: incidentId.trim() || null,
      estimated_completion_at: etaAt ? new Date(etaAt).toISOString() : null,
      published: true,
    });
    if (!saved) return;
    setConfirmPublish(false);
    setTitleEn("");
    setTitleMr("");
    setTitleHi("");
    setBodyEn("");
    setBodyMr("");
    setBodyHi("");
    setCategory("");
    setIncidentId("");
    setEtaAt("");
  }
  async function verifySelected() {
    if (!selected || !vConfirm) return;
    const body: {
      version: number;
      status?: string;
      estimated_completion_at?: string;
      body_en?: string;
      body_mr?: string;
      body_hi?: string;
    } = { version: selected.version };
    if (vStatus) body.status = vStatus;
    if (vEta) body.estimated_completion_at = new Date(vEta).toISOString();
    if (vNoteEn.trim()) body.body_en = vNoteEn;
    if (vNoteMr.trim()) body.body_mr = vNoteMr;
    if (vNoteHi.trim()) body.body_hi = vNoteHi;
    if (!(await c.verifyAdvisory(zone, selected.id, body))) return;
    setVConfirm(false);
    setVNoteEn("");
    setVNoteMr("");
    setVNoteHi("");
  }
  return (
    <details className="areaUpdates">
      <summary>
        {t[45]} · {t[46]}
      </summary>
      <label>
        {t[5]}
        <select value={zone} onChange={(e) => setZone(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {talukaName(z, lang)}
            </option>
          ))}
        </select>
      </label>
      {forecast && (
        <div className="notice">
          <b>
            {j(lang, "radar")} · {radarText(c, zone, lang)}
          </b>
          <button
            onClick={() => {
              setTitleEn(
                zone +
                  " · " +
                  (items.find((i) => i.code === forecast.category)?.label ??
                    forecast.category) +
                  " service update",
              );
              setBodyEn(
                "Service reports in " +
                  zone +
                  " are " +
                  forecast.trend +
                  ". " +
                  (forecast.level === "overdue"
                    ? "A service target has passed."
                    : "Service deadlines are being monitored.") +
                  " Please follow this advisory for verified updates.",
              );
              setCategory(forecast.category);
              setSeverity(
                ["high", "overdue"].includes(forecast.level)
                  ? "HIGH"
                  : "MEDIUM",
              );
              setConfirmPublish(false);
              setEtaAt("");
              setIncidentId("");
              setTitleMr("");
              setTitleHi("");
              setBodyMr("");
              setBodyHi("");
              setStatus("IN_PROGRESS");
            }}
          >
            Draft advisory for review
          </button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          publish();
        }}
      >
        <div className="grid2">
          <label>
            {t[67]} EN
            <input
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
            />
          </label>
          <label>
            {t[67]} MR
            <input
              value={titleMr}
              onChange={(e) => setTitleMr(e.target.value)}
            />
          </label>
          <label>
            {t[67]} HI
            <input
              value={titleHi}
              onChange={(e) => setTitleHi(e.target.value)}
            />
          </label>
          <label>
            {t[66]} EN
            <textarea
              value={bodyEn}
              onChange={(e) => setBodyEn(e.target.value)}
            />
          </label>
          <label>
            {t[66]} MR
            <textarea
              value={bodyMr}
              onChange={(e) => setBodyMr(e.target.value)}
            />
          </label>
          <label>
            {t[66]} HI
            <textarea
              value={bodyHi}
              onChange={(e) => setBodyHi(e.target.value)}
            />
          </label>
          <label>
            {t[62]}
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              {["INFO", "LOW", "MEDIUM", "HIGH"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            {t[63]}
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {[
                "SCHEDULED",
                "IN_PROGRESS",
                "DELAYED",
                "RESOLVED",
                "CANCELLED",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            {t[6]}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">—</option>
              {items.map((i) => (
                <option key={i.code} value={i.code}>
                  {i.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t[59]}
            <input
              type="datetime-local"
              value={etaAt}
              onChange={(e) => setEtaAt(e.target.value)}
            />
          </label>
        </div>
        <label>
          Incident ID (optional)
          <input
            value={incidentId}
            onChange={(e) => setIncidentId(e.target.value)}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={confirmPublish}
            onChange={(e) => setConfirmPublish(e.target.checked)}
          />
          {t[64]}
        </label>
        <button
          className="primary"
          disabled={
            c.busy || !confirmPublish || !titleEn.trim() || !bodyEn.trim()
          }
        >
          {t[45]}
        </button>
      </form>
      {detail && (
        <div className="verifyBox">
          <h4>{t[65]}</h4>
          <label>
            {t[35]}
            <select value={selId} onChange={(e) => setSelId(e.target.value)}>
              <option value="">—</option>
              {detail.advisories.map((a) => (
                <option key={a.id} value={a.id}>
                  {localAdvisory(a, lang).title} · v{a.version}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <>
              <div className="grid2">
                <label>
                  {t[63]}
                  <select
                    value={vStatus}
                    onChange={(e) => setVStatus(e.target.value)}
                  >
                    <option value="">—</option>
                    {[
                      "SCHEDULED",
                      "IN_PROGRESS",
                      "DELAYED",
                      "RESOLVED",
                      "CANCELLED",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t[59]}
                  <input
                    type="datetime-local"
                    value={vEta}
                    onChange={(e) => setVEta(e.target.value)}
                  />
                </label>
                <label>
                  {t[66]} EN
                  <input
                    value={vNoteEn}
                    onChange={(e) => setVNoteEn(e.target.value)}
                  />
                </label>
                <label>
                  {t[66]} MR
                  <input
                    value={vNoteMr}
                    onChange={(e) => setVNoteMr(e.target.value)}
                  />
                </label>
                <label>
                  {t[66]} HI
                  <input
                    value={vNoteHi}
                    onChange={(e) => setVNoteHi(e.target.value)}
                  />
                </label>
              </div>
              <label className="row">
                <input
                  type="checkbox"
                  checked={vConfirm}
                  onChange={(e) => setVConfirm(e.target.checked)}
                />
                {t[65]} · v{selected.version}
              </label>
              <button
                className="primary"
                disabled={!vConfirm || c.busy}
                onClick={verifySelected}
              >
                {t[46]}
              </button>
            </>
          )}
        </div>
      )}
    </details>
  );
}
function Snow() {
  return (
    <div className="snow" aria-hidden>
      {Array.from({ length: 22 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 100) + "%",
            width: 2 + (i % 4),
            animationDelay: -i * 1.78 + "s",
            animationDuration: 3 + (i % 5) + "s",
          }}
        />
      ))}
    </div>
  );
}
// A local judging build can link to a separate staff lab. Never forward
// credentials or enable this shortcut on remotely hosted deployments.
const demoPort = Number(import.meta.env.VITE_MFA_DEMO_PORT);
const localLab =
  location.protocol === "http:" &&
  ["localhost", "127.0.0.1"].includes(location.hostname) &&
  Number.isInteger(demoPort) &&
  demoPort >= 1024 &&
  demoPort <= 65535;
const staffLab = localLab && Number(location.port) === demoPort;
function MfaDemoLink({ lang }: { lang: Locale }) {
  if (!localLab || staffLab) return null;
  return (
    <a
      className="mfaDemoLink"
      href={`http://127.0.0.1:${demoPort}/app/`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ShieldCheck aria-hidden size={19} />
      <span>{j(lang, "tryMfa")}</span>
      <span aria-hidden>↗</span>
    </a>
  );
}

function App() {
  const narrow = useMedia("(max-width:759px)");
  const [winter, setWinter] = useState(false);
  const c = useChat(
    location.protocol === "file:" ? "http://127.0.0.1:8741" : location.origin,
    uuid,
    window.vault,
  );
  const tg = useTelegram(c);
  const [signup, register] = useState(false),
    [repeat, again] = useState("");
  useEffect(() => {
    if (c.auth) {
      register(false);
      again("");
      set("");
    }
  }, [c.auth]);
  const [a, set] = useState(staffLab ? "admin" : "citizen"),
    [p, password] = useState(""),
    [lang, locale] = useState<Locale>(target.lang),
    [dark, theme] = useState(false),
    [rail, toggle] = useState(!!target.ref || innerWidth > 850),
    [panel, inspect] = useState(false),
    [palette, open] = useState(false),
    [q, query] = useState(""),
    [reduce, reduceMotion] = useState(false),
    [view, setView] = useState<"chat" | "map">("chat"),
    [zone, setZone] = useState(""),
    [newsZone, showNews] = useState(""),
    [intakeOpen, setIntakeOpen] = useState(true),
    [helplineOpen, setHelplineOpen] = useState(false);
  const t = labels[lang],
    tl = threadLabels[lang],
    events = c.events.filter((e) => e.chat === c.chat),
    staff = c.auth?.role !== "citizen";
  useEffect(() => {
    if (c.auth) toggle(c.auth.role === "citizen" && innerWidth > 850);
  }, [c.auth?.account]);
  const chatTeams = useChatTeams(c, lang);
  const end = useRef<HTMLDivElement>(null);
  const spoken = useRef(0);
  useEffect(() => {
    if (!c.ticket) end.current?.scrollIntoView({ block: "nearest" });
  }, [c.chat, events.length, c.current?.version]);
  useEffect(() => {
    const latest = events
      .filter((e) => e.kind === "message.delta")
      .slice(-1)[0];
    spoken.current = latest?.seq ?? 0;
    return stopSpeaking;
  }, [c.chat, c.auth]);
  useEffect(() => {
    const bot = events.filter((e) => e.kind === "message.delta").slice(-1)[0];
    if (!bot || !c.voiceOut || bot.seq === spoken.current) return;
    spoken.current = bot.seq;
    speakText(bot.payload.text, bot.payload.lang ?? lang);
  }, [events, c.voiceOut]);
  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    function resize() {
      if (innerWidth <= 850) toggle(false);
    }
    window.addEventListener("resize", resize);
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        open(false);
        query("");
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        open(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "j")
        document.getElementById("composer")?.focus();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setView((v) => (v === "map" ? "chat" : "map"));
      }
    }
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  }, []);
  function choose(id: string) {
    setView("chat");
    query("");
    c.select(id);
    c.type("");
    open(false);
    if (innerWidth <= 850) toggle(false);
  }
  function askZone(z: string) {
    setView("chat");
    choose("");
    void c.regionPrompt(z, "ask", lang);
  }
  function reportZone(z: string) {
    setView("chat");
    void c.regionPrompt(z, "report", lang);
  }
  function openMap(z: string) {
    setZone(z);
    setView("map");
  }
  const settings = (
    <div className="row">
      <Globe2 />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => locale(e.target.value as Locale)}
      >
        <option value="en">English</option>
        <option value="mr">मराठी</option>
        <option value="hi">हिन्दी</option>
      </select>
      <button
        type="button"
        title={mapCopy[lang][7]}
        aria-pressed={winter}
        className="snowSwitch"
        onClick={() => setWinter(!winter)}
      >
        <Snowflake />
      </button>
      <button
        type="button"
        aria-label={voiceLabel("autoSpeak", lang)}
        title={voiceLabel("autoSpeak", lang)}
        aria-pressed={!!c.voiceOut}
        onClick={() => {
          if (!c.voiceOut) {
            const latest = events
              .filter((e) => e.kind === "message.delta")
              .slice(-1)[0];
            if (latest) spoken.current = latest.seq;
          } else stopSpeaking();
          c.setVoiceOut(!c.voiceOut);
        }}
      >
        <Volume2 />
      </button>
      <button type="button" aria-label="Theme" onClick={() => theme(!dark)}>
        {dark ? <Sun /> : <Moon />}
      </button>
    </div>
  );
  const latest = c.unread.at(-1);
  const [dismissed, dismiss] = useState(0);
  useEffect(() => {
    dismiss(0);
  }, [c.auth]);
  useEffect(() => {
    if (!latest) return;
    const timer = setTimeout(() => dismiss(latest.seq), 6000);
    return () => clearTimeout(timer);
  }, [latest?.seq]);
  function jump() {
    if (latest) {
      dismiss(latest.seq);
      choose(latest.chat);
    }
  }
  const list = c.history
    .filter(
      (h) =>
        h.draft.description?.toLowerCase().includes(q.toLowerCase()) ||
        c.cases
          .find((x) => x.chat === h.chat)
          ?.ref.toLowerCase()
          .includes(q.toLowerCase()) ||
        !q,
    )
    .map((h) => {
      const ticket = c.cases.find((x) => x.chat === h.chat);
      const isHelpline = h.draft.channel === "helpline_sim";
      return (
        <button
          className={"history " + (h.chat === c.chat ? "selected" : "")}
          key={h.chat}
          onClick={() => choose(h.chat)}
        >
          <span className="historyTitle">
            {c.unread.some((e) => e.chat === h.chat) && (
              <span className="unreadDot" aria-label={j(lang, "unread")} />
            )}
            <span className="historyText">
              {h.draft.description ||
                (c.events.some(
                  (e) => e.chat === h.chat && e.kind === "evidence",
                )
                  ? j(lang, "photoDraft")
                  : h.draft.zone || t[0])}
            </span>
          </span>
          {(isHelpline || ticket) && (
            <span className="historyMeta">
              {isHelpline && (
                <em className="historyTag">{helplineBadge(lang)}</em>
              )}
              {ticket && (
                <small>
                  {ticket.ref.slice(-6)} · {statusLabel(ticket.state, lang)}
                </small>
              )}
            </span>
          )}
        </button>
      );
    });
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "user"}>
      <div
        className={"shell " + (dark ? "dark " : "") + (reduce ? "still" : "")}
      >
        {!c.auth ? (
          <div className="login">
            <section className="art">
              <Brand />
              <div className="land">
                <Orb active />
                <h1>{welcome[lang]}</h1>
                <p>मराठी　 /　 हिन्दी　 /　 English</p>
              </div>
              <small>NANDED · CIVIC SERVICES</small>
            </section>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (c.mfaRequired) {
                  void c.verifyMfa();
                  return;
                }
                void c.signin(a, p, signup, repeat);
                again("");
                password("");
              }}
            >
              {settings}
              {c.mfaRequired ? (
                <>
                  <h2>{j(lang, "otpTitle")}</h2>
                  <div className="notice">
                    <strong className="row">
                      <ShieldCheck aria-hidden />
                      {j(lang, "otpDemo")}
                    </strong>
                    <small className="otpHelp">{j(lang, "otpHelp")}</small>
                  </div>
                  <label>
                    {j(lang, "otpLabel")}
                    <input
                      key="otp"
                      required
                      autoFocus
                      type="text"
                      className="otpInput"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      pattern="[0-9]{6}"
                      readOnly={c.busy}
                      value={c.otp}
                      onChange={(e) => c.enterOtp(e.target.value)}
                    />
                  </label>
                  {c.error && <p role="alert">{signInError(lang, c.error)}</p>}
                  <button
                    className="primary"
                    disabled={c.busy || c.otp.length !== 6}
                  >
                    {j(lang, "otpVerify")}
                    <ArrowRight />
                  </button>
                  <button type="button" disabled={c.busy} onClick={c.cancelMfa}>
                    {j(lang, "back")}
                  </button>
                </>
              ) : (
                <>
                  <h2>{signup ? j(lang, "create") : t[4]}</h2>
                  {!signup &&
                    (staffLab ? (
                      <div className="notice mfaIntro">
                        <strong className="row">
                          <ShieldCheck aria-hidden />
                          {j(lang, "staffDemo")}
                        </strong>
                        <small className="otpHelp">
                          {j(lang, "staffDemoHelp")}
                        </small>
                      </div>
                    ) : (
                      <MfaDemoLink lang={lang} />
                    ))}
                  {signup && <small>{j(lang, "help")}</small>}
                  <label>
                    {t[22]}
                    <input
                      required
                      autoComplete="username"
                      spellCheck={false}
                      value={a}
                      onChange={(e) => set(e.target.value)}
                    />
                  </label>
                  <label>
                    {t[21]}
                    <input
                      type="password"
                      required
                      autoComplete={
                        signup ? "new-password" : "current-password"
                      }
                      value={p}
                      onChange={(e) => password(e.target.value)}
                    />
                  </label>
                  {signup && (
                    <label>
                      {j(lang, "repeat")}
                      <input
                        type="password"
                        required
                        autoComplete="new-password"
                        value={repeat}
                        onChange={(e) => again(e.target.value)}
                      />
                    </label>
                  )}
                  {c.error && <p role="alert">{signInError(lang, c.error)}</p>}
                  {signup && repeat && repeat !== p && (
                    <p role="alert">{j(lang, "mismatch")}</p>
                  )}
                  <button
                    className="primary"
                    disabled={
                      c.busy || !a.trim() || !p || (signup && p !== repeat)
                    }
                  >
                    {signup ? j(lang, "submit") : t[4]}
                    <ArrowRight />
                  </button>
                  <button
                    type="button"
                    disabled={c.busy}
                    onClick={() => {
                      register(!signup);
                      set("");
                      again("");
                      password("");
                      c.fail("");
                    }}
                  >
                    {j(lang, signup ? "back" : "create")}
                  </button>
                </>
              )}
              <Timeline lang={lang} c={c} />
              <small>
                <ShieldCheck />
                HackFusion · Synthetic demo
              </small>
            </form>
          </div>
        ) : (
          <>
            {rail && (
              <aside>
                <div className="row">
                  <Brand />
                  <button className="mobile" onClick={() => toggle(false)}>
                    <X />
                  </button>
                </div>
                {!staff && (
                  <>
                    <button className="primary" onClick={() => choose("")}>
                      <Plus />
                      {t[0]}
                    </button>
                    <button
                      onClick={() => {
                        setView("map");
                        if (innerWidth <= 850) toggle(false);
                        open(false);
                      }}
                    >
                      <Waypoints />
                      {t[52]}
                    </button>
                    <button onClick={() => open(true)}>
                      <Search />
                      {t[23]}
                      <kbd>Ctrl K</kbd>
                    </button>
                    {tg.bot && (
                      <div className="telegramSettings">
                        <button disabled={c.busy} onClick={tg.toggle}>
                          <MessagesSquare />
                          {j(
                            lang,
                            tg.connected
                              ? "telegramStop"
                              : tg.code
                                ? "telegramCancel"
                                : "telegramLink",
                          )}
                        </button>
                        {tg.code && (
                          <div role="status">
                            <strong>@{tg.bot}</strong>
                            <p>{j(lang, "telegramInfo")}</p>
                            <code dir="ltr">/link {tg.code}</code>
                          </div>
                        )}
                      </div>
                    )}
                    <Community c={c} lang={lang} />
                    <small>{t[12]}</small>
                    <div className="grow scroll">
                      <Timeline lang={lang} c={c} />
                      {list}
                    </div>
                  </>
                )}
                {staff && <div className="grow" />}
                <MfaDemoLink lang={lang} />
                <button
                  type="button"
                  className="phoneSnow"
                  aria-pressed={winter}
                  onClick={() => setWinter(!winter)}
                >
                  <Snowflake />
                  {mapCopy[lang][7]}
                </button>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={reduce}
                    onChange={(e) => reduceMotion(e.target.checked)}
                  />
                  {j(lang, "reduceMotion")}
                </label>
                <button
                  onClick={() => {
                    stopSpeaking();
                    c.logout();
                    setView("chat");
                    setZone("");
                    inspect(false);
                    query("");
                    open(false);
                  }}
                >
                  <LogOut />
                  {c.auth.account} · {t[13]}
                </button>
              </aside>
            )}
            <main>
              <header className="row">
                <button
                  aria-label={staff ? t[22] : t[12]}
                  aria-expanded={rail}
                  onClick={() => {
                    if (innerWidth <= 850) inspect(false);
                    toggle(!rail);
                  }}
                >
                  <PanelLeft />
                </button>
                {!staff && (
                  <button
                    type="button"
                    className="secondary helplineBtn"
                    aria-label={
                      lang === "mr"
                        ? "हेल्पलाइन कीपॅड"
                        : lang === "hi"
                          ? "हेल्पलाइन कीपैड"
                          : "Helpline keypad"
                    }
                    title="Helpline Call (Demo)"
                    onClick={() => setHelplineOpen(true)}
                  >
                    <Phone />
                    <span>
                      {lang === "mr"
                        ? "हेल्पलाइन"
                        : lang === "hi"
                          ? "हेल्पलाइन"
                          : "Helpline"}
                    </span>
                  </button>
                )}
                {!staff && (
                  <button
                    className="notificationBell"
                    disabled={!latest}
                    aria-label={
                      j(lang, "bell") +
                      " · " +
                      j(lang, "unread") +
                      " " +
                      c.unread.length
                    }
                    onClick={jump}
                  >
                    <Bell />
                    {latest && <span>{c.unread.length}</span>}
                  </button>
                )}
                {!staff && !c.ticket && c.current && (
                  <button
                    className="intakeToggle"
                    aria-pressed={intakeOpen}
                    aria-label={intakeLabelSet(lang).draftTitle}
                    title={
                      intakeLabelSet(lang)[
                        intakeOpen ? "hideDraft" : "showDraft"
                      ]
                    }
                    onClick={() => setIntakeOpen(!intakeOpen)}
                  >
                    <FileCheck2 />
                    <span>{draftCompletion(c.current.draft).percent}%</span>
                  </button>
                )}
                {c.catalog?.lab && !staff && (
                  <button
                    onClick={c.simulateOffline}
                    aria-pressed={c.simulated}
                  >
                    {c.simulated
                      ? words(lang)("Reconnect", "पुन्हा जोडा", "फिर जुड़ें")
                      : words(lang)("Go offline", "ऑफलाइन जा", "ऑफ़लाइन जाएँ")}
                  </button>
                )}
                <small className="connection">
                  {c.online ? "● " + j(lang, "online") : t[28]}
                </small>
                {staff && (
                  <strong className="staffIdentity">{c.auth.account}</strong>
                )}
                <div className="grow" />
                {!staff && <Community c={c} lang={lang} coin />}
                <div className="row viewToggle">
                  <button
                    title={t[51]}
                    className={view === "chat" ? "primary" : ""}
                    aria-label={t[51]}
                    aria-pressed={view === "chat"}
                    onClick={() => setView("chat")}
                  >
                    <MessagesSquare />
                  </button>
                  <button
                    title={t[52]}
                    className={view === "map" ? "primary" : ""}
                    aria-label={t[52]}
                    aria-pressed={view === "map"}
                    onClick={() => setView("map")}
                  >
                    <MapPinned />
                  </button>
                </div>
                {settings}
                <button
                  aria-label={t[17]}
                  onClick={() => {
                    if (innerWidth <= 850) toggle(false);
                    inspect(!panel);
                  }}
                >
                  <Activity />
                </button>
              </header>
              {c.caseAlert && c.caseAlert.seq > dismissed ? (
                <div className="noticeToast" role="status">
                  <button onClick={() => dismiss(c.caseAlert!.seq)}>
                    <Bell />
                    {c.caseAlert.kind === "hotspot.report"
                      ? reportLabels(lang).received +
                        " · " +
                        c.caseAlert.payload.zone +
                        words(lang)(
                          " · Policy & fieldwork",
                          " · धोरण आणि क्षेत्रकार्य",
                          " · नीति और क्षेत्रकार्य",
                        )
                      : c.caseAlert.payload.text}
                  </button>
                </div>
              ) : (
                latest &&
                latest.seq > dismissed && (
                  <div className="noticeToast" role="status">
                    <button onClick={jump}>
                      <Bell />
                      {j(lang, notificationKind(latest)!)}
                      {latest.payload.ref && " · " + latest.payload.ref}
                    </button>
                  </div>
                )
              )}
              {c.error && (
                <button role="alert" onClick={() => c.fail("")}>
                  <TriangleAlert />
                  {localizeError(c.error, lang, c.errorCode)}
                  <X />
                </button>
              )}
              {c.pending.map((item) => (
                <button
                  key={item.op.local}
                  onClick={() => choose(item.op.local)}
                >
                  {t[14]} · {item.status} · {item.op.local.slice(0, 8)}
                </button>
              ))}
              {view === "map" ? (
                <MapView
                  c={c}
                  t={t}
                  lang={lang}
                  zone={zone}
                  setZone={setZone}
                  onAsk={askZone}
                  onReport={reportZone}
                  canReport={!staff}
                />
              ) : staff ? (
                <Staff c={c} t={t} lang={lang} />
              ) : (
                <div className="chatWorkspace">
                  <div className="chatCol">
                    <div
                      className="scroll flow"
                      key={c.ticket?.ref ?? "intake"}
                    >
                      <div className="content">
                        {!c.chat ? (
                          <div className="empty">
                            <div className="phoneBanner">
                              <Brand />
                            </div>
                            <Orb active={c.busy} />
                            <h1>{welcome[lang]}</h1>
                            <div className="suggestions">
                              {homeActions(c, lang, openMap, choose).map(
                                (action) => {
                                  const Icon = {
                                    report: Plus,
                                    map: MapPinned,
                                    issues: MessagesSquare,
                                    case: MessagesSquare,
                                    news: Waypoints,
                                    policy: FileCheck2,
                                  }[action.kind];
                                  return (
                                    <button
                                      key={action.kind}
                                      data-action={action.kind}
                                      disabled={
                                        c.busy ||
                                        ((action.kind === "policy" ||
                                          action.kind === "report") &&
                                          !!c.text.trim())
                                      }
                                      onClick={action.run}
                                    >
                                      <Icon />
                                      <strong>{action.title}</strong>
                                      <span>{action.detail}</span>
                                      <ChevronRight className="actionArrow" />
                                    </button>
                                  );
                                },
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            {c.ticket && (
                              <Receipt
                                key={c.ticket.ref}
                                lang={lang}
                                c={c}
                                t={t}
                                r={c.ticket}
                              />
                            )}
                            <div className={c.ticket ? "pastMessages" : ""}>
                              {c.ticket &&
                                events.some((e) =>
                                  [
                                    "message",
                                    "message.delta",
                                    "case.message",
                                  ].includes(e.kind),
                                ) && (
                                  <h3>
                                    <MessagesSquare />
                                    {j(lang, "conversation")}
                                  </h3>
                                )}
                              {newsZone && (
                                <NewsStrip
                                  c={c}
                                  zone={newsZone}
                                  lang={lang}
                                  onDismiss={() => showNews("")}
                                />
                              )}
                              {events.slice(-200).map((e) =>
                                [
                                  "message",
                                  "message.delta",
                                  "case.message",
                                ].includes(e.kind) ? (
                                  <ConversationMessage
                                    key={e.seq}
                                    event={e}
                                    lang={lang}
                                    submitted={!!c.ticket}
                                  />
                                ) : e.kind === "news_items" ? (
                                  <NewsCards
                                    lang={lang}
                                    key={e.seq}
                                    items={e.payload.items ?? []}
                                    onOpen={(z) =>
                                      showNews(z || e.payload.zone || "Nanded")
                                    }
                                  />
                                ) : e.kind === "region_status" ? (
                                  <RegionStatusCard
                                    key={e.seq}
                                    t={t}
                                    lang={lang}
                                    payload={e.payload}
                                    onMap={openMap}
                                    onReport={reportZone}
                                  />
                                ) : e.kind === "case.callback_request" ? (
                                  <small className="threadEvent" key={e.seq}>
                                    <ShieldCheck /> {tl.requestSent}:{" "}
                                    {e.payload.text}
                                  </small>
                                ) : e.kind === "case.callback_shared" ? (
                                  <small className="threadEvent" key={e.seq}>
                                    <ShieldCheck /> {tl.contactShared} ·{" "}
                                    {tl.expiry}
                                  </small>
                                ) : e.kind === "case.callback_revoked" ? (
                                  <small className="threadEvent" key={e.seq}>
                                    <ShieldCheck /> {tl.contactRevoked}
                                  </small>
                                ) : e.kind === "case.escalated" ? (
                                  <small className="threadEvent" key={e.seq}>
                                    <ShieldCheck /> {tl.escalated}:{" "}
                                    {e.payload.text}
                                  </small>
                                ) : e.kind === "evidence" ? (
                                  <small key={e.seq}>
                                    {j(lang, "photoDraft")}
                                  </small>
                                ) : null,
                              )}
                            </div>
                            {chatTeams && (
                              <section
                                className="signalBox chatTeams"
                                aria-label={chatTeams.heading}
                              >
                                <strong>{chatTeams.heading}</strong>
                                {chatTeams.items.map((item) => (
                                  <label key={item.service}>
                                    <input
                                      type="checkbox"
                                      checked={item.checked}
                                      disabled={
                                        item.primary || chatTeams.disabled
                                      }
                                      onChange={item.toggle}
                                    />
                                    {item.label}
                                  </label>
                                ))}
                                <small>{chatTeams.hint}</small>
                                {!chatTeams.saved && (
                                  <button
                                    type="button"
                                    className="primary"
                                    disabled={chatTeams.disabled}
                                    onClick={chatTeams.save}
                                  >
                                    {chatTeams.action}
                                  </button>
                                )}
                              </section>
                            )}
                            {!c.ticket &&
                            c.current &&
                            needsAreaPin(c.current.draft, c.catalog?.items) &&
                            !c.pending.some((p) => p.op.local === c.chat) ? (
                              <ChatLocation
                                key={c.chat}
                                c={c}
                                lang={c.current.draft.lang || lang}
                              />
                            ) : narrow && !c.ticket && c.current?.version ? (
                              <div className="narrowDraft">
                                <DraftCard
                                  lang={lang}
                                  key={c.chat}
                                  c={c}
                                  t={t}
                                />
                              </div>
                            ) : null}
                            {c.busy && <Orb active />}
                            <div ref={end} />
                          </>
                        )}
                      </div>
                    </div>
                    {c.ticket ? (
                      <footer className="caseFooter">
                        <button
                          className="secondary"
                          onClick={() => choose("")}
                        >
                          <Plus />
                          {t[0]}
                        </button>
                      </footer>
                    ) : (
                      <>
                        <QuickChips c={c} lang={lang} />
                        <Composer
                          c={c}
                          t={t}
                          snow={winter}
                          lang={lang}
                          onAnalyzed={() => setIntakeOpen(true)}
                        />
                      </>
                    )}
                  </div>
                  {!narrow && !c.ticket && c.current && intakeOpen && (
                    <IntakeSidebar
                      c={c}
                      t={t}
                      lang={lang}
                      onCollapse={() => setIntakeOpen(false)}
                    />
                  )}
                </div>
              )}
            </main>
            {panel && (
              <aside className="panel scroll">
                <button onClick={() => inspect(false)}>
                  <Activity />
                  {t[17]}
                  <X />
                </button>
                {events
                  .filter((e) => e.kind.startsWith("node"))
                  .map((e) => (
                    <details key={e.seq}>
                      <summary>
                        {e.payload.node} · {e.kind.split(".")[1]}
                      </summary>
                      {new Date(e.at).toLocaleTimeString()} {e.payload.decision}{" "}
                      {e.payload.evidence?.join(" ")}
                    </details>
                  ))}
                <small>{c.ticket?.trace}</small>
              </aside>
            )}
            {helplineOpen && !staff && (
              <HelplineDialog
                c={c}
                lang={lang}
                onClose={() => setHelplineOpen(false)}
                onDraftReady={(language) => {
                  setHelplineOpen(false);
                  locale(language);
                  setIntakeOpen(true);
                }}
                onOpenHistory={(chatId, language) => {
                  setHelplineOpen(false);
                  locale(language);
                  choose(chatId);
                }}
              />
            )}
            {palette && (
              <div className="shade" onClick={() => open(false)}>
                <article role="dialog" onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    placeholder={t[23]}
                    value={q}
                    onChange={(e) => query(e.target.value)}
                  />
                  <button
                    onClick={() => {
                      setView("map");
                      open(false);
                    }}
                  >
                    <Waypoints />
                    {t[52]}
                  </button>
                  {list}
                </article>
              </div>
            )}
          </>
        )}
      </div>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

function Passport({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const { rows, toggle } = usePassport(c, r);
  const notes = reviewNotes(r, lang);
  return (
    <div className="passport">
      {notes && <p className="passportNotes">{notes}</p>}
      <button
        className="passportToggle"
        type="button"
        aria-expanded={!!rows}
        onClick={toggle}
      >
        <ShieldCheck aria-hidden /> Decision Passport
        {rows ? <Minus aria-hidden /> : <Plus aria-hidden />}
      </button>
      {!!rows?.length && (
        <ol className="decisionLog">
          {rows.map((e) => {
            const view = passportView(e, lang);
            return (
              <li key={e.id}>
                <span className="decisionNumber">#{e.seq}</span>
                <div>
                  <div className="decisionTitle">
                    <strong>{view.title}</strong>
                    {view.outcome && <span>{view.outcome}</span>}
                    {view.flags.map((flag) => (
                      <span className="decisionFlag" key={flag}>
                        {flag}
                      </span>
                    ))}
                  </div>
                  <div className="decisionMeta">
                    {view.actor} ·{" "}
                    <time dateTime={e.at}>{localDate(lang, e.at)}</time>
                  </div>
                  {view.rationale && <p>{view.rationale}</p>}
                  <details>
                    <summary>{j(lang, "activity")}</summary>
                    <dl>
                      {view.fields.map(([key, value]) => (
                        <div key={key}>
                          <dt>{key}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
