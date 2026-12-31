export async function health(base: string) {
  try {
    return (await fetch(base + "/health/ready")).ok ? "Online" : "Unavailable";
  } catch {
    return "Offline";
  }
}
import { useEffect, useState, useRef } from "react";
export * from "./areaReports";
export * from "./signals";
export * from "./lab";
export type Service = "water" | "electric" | "road" | "drainage";
export type ImpactScore = {
  score: number;
  tier: "low" | "moderate" | "high" | "critical";
  dimensions: Record<
    "safety" | "congestion" | "population" | "duration_risk" | "recurrence",
    number
  >;
  factors: string[];
  rationale: string;
  source: "rules" | "deepseek";
  disclaimer: string;
};
export type PhotoCheck = {
  ai_generated: boolean;
  is_authentic: boolean;
  verdict: "authentic_likely" | "uncertain" | "suspected_ai";
  signals: string[];
  score: number;
  source: "local_model" | "forensics";
  disclaimer: string;
  blocked?: boolean;
  warning?: boolean;
};
export type Draft = {
  impact?: ImpactScore;
  ai_review_required?: boolean;
  selected_services?: Service[];
  dept_clarification?: {
    prompt: string;
    primary: Service;
    confirmed: Service[];
    candidates: {
      service: Service;
      category: string;
      label: string;
      dept: string;
    }[];
  };
  photo_unresolved?: boolean;
  answers?: import("./lab").Answers;
  assisted?: import("./lab").Assistant;
  filed_by?: { helper: boolean; role: string };

  lang?: "en" | "mr" | "hi";
  channel?: string;
  description: string;
  category: string;
  zone: string;
  urgency: string;
  urgency_estimate?: { source: "model" | "rules"; factors: string[] };
  affected: number | null;
  consent?: boolean;
  missing?: string[];
  entities?: string[];
  policy_version?: string;
  policy_gate?: "RESTRICTED" | "MANUAL" | "MOCK_ONLY" | "ASSIGN";
  risk?: boolean;
  lat?: number | null;
  lon?: number | null;
  locality?: string | null;
  location_precision?: "pin" | "taluka" | "gps" | null;
};
export type Chat = {
  chat: string;
  version: number;
  draft: Partial<Draft>;
  pack: string;
};
export const delayReasons = [
  "materials",
  "access",
  "weather",
  "coordination",
  "inspection",
] as const;
export type DelayReason = (typeof delayReasons)[number];
export const slaSteps = [
  "pre_breach",
  "breach",
  "department_escalation",
  "district_escalation",
  "mandatory_review",
] as const;
export type SlaAlert = {
  step: (typeof slaSteps)[number];
  recipient: string;
  reason: DelayReason | null;
  target: string | null;
  needs_update: boolean;
  needs_review: boolean;
  acknowledged: boolean;
};
export type Ticket = {
  impact?: ImpactScore;
  ai_review_required?: boolean;
  notified_depts?: string[];
  notified_at?: string | null;
  linked_services?: Service[];
  external_alert_queued?: boolean;
  linked_work?: {
    name: string;
    dept: string;
    owner?: string | null;
    status: string;
    depends?: string | null;
    frozen: boolean;
    deadline?: string | null;
  }[];
  masked_count?: number;
  followup?: string[];
  policy_version?: string;
  evidence_mode?: string;
  level?: number;
  needs_human_intervention?: boolean;
  awaiting_confirmation?: boolean;
  reminded?: boolean;
  verification?: {
    ai_check?: PhotoCheck;
    pending?: boolean;
    verdict: string;
    similarity: number;
    has_gps: boolean;
    mismatch: boolean;
    weak: boolean;
    timestamp: boolean;
    paired: boolean;
  };

  route_hint?: { category: string; department: string };
  completion_max_distance_m?: number;
  urgency?: string;
  oversight?: boolean;
  sla?: SlaAlert | null;
  estimate?: string;
  supporters?: number;
  closure_alert?: string;
  chat: string;
  ref: string;
  category: string;
  zone: string;
  state: string;
  version: number;
  deadline: string;
  trace: string;
  description?: string;
  incident?: string;
  restricted?: boolean;
  hidden?: boolean;
  department?: string;
  confidence?: number;
  reason?: string;
  episode?: number;
  circle?: { active: number; total: number };
  community_review?: number;
  duplicate?: {
    candidate: string;
    score: number;
    anchor?: string;
    anchor_at?: string;
    reported_at?: string;
    zone?: string;
    service?: string;
    similarity?: number;
    related?: string[];
  };
  sentiment?: string;
  evidence?: string[];
  last_action?: string;
  priority?: number;
  unmask?: boolean;
  location?: {
    lat: number | null;
    lon: number | null;
    locality: string | null;
    precision: string | null;
  } | null;
};
export type CaseMessage = {
  id: string;
  sender: string;
  kind: string;
  body: string;
  at: string;
  audit: string | null;
  mine?: boolean;
};
export type ThreadQuota = {
  cooldown_until: string | null;
  unanswered_remaining: number;
  hour_remaining: number;
  day_remaining: number;
  episode_remaining: number;
  can_escalate: boolean;
  escalate_reason: "overdue_or_24h_required" | "cooldown" | "ok";
  escalate_available_at: string | null;
  callback_updates_remaining: number;
};
export type CaseThreadState = {
  ref: string;
  restricted: boolean;
  callback_allowed: boolean;
  callback_state: "none" | "requested" | "shared" | "expired" | "unavailable";
  callback_expires: string | null;
  messages: CaseMessage[];
  quota?: ThreadQuota;
};
export type CallbackContact = {
  contact: string;
  consented_at: string;
  expires: string;
  verified_consent: true;
};
export type CallbackReceipt = {
  shared: boolean;
  expires?: string;
  message: string;
};
export type Activity = {
  seq: number;
  chat: string;
  kind: string;
  at: string;
  trace: string;
  payload: Partial<Ticket> & {
    text?: string;
    node?: string;
    mode?: string;
    kind?: string;
    decision?: string;
    id?: string;
    evidence?: string[];
    advisories?: RegionalAdvisory[];
    clusters?: RegionCluster[];
    eta?: string | null;
    verified_count?: number;
    sender?: string;
    recipient?: string;
    expires?: string;
    lang?: string;
    phrased?: boolean;
    count?: number | null;
    matches?: MatchCandidate[];
    items?: NewsItem[];
    citations?: NewsItem[];
    zone?: string;
    provider?: string;
    model?: string | null;
    method?: string;
    suggested_category?: string;
    summary?: string;
    extracted_text?: string;
    urgency_hint?: string;
    hazard_flags?: string[];
    confidence?: number;
    risky?: boolean;
    suggestion?: VisionSuggestion;
    task?: string;
    from?: string;
    to?: string;
    state_hash?: string;
  };
};
export type Catalog = {
  lab?: boolean;
  pack: string;
  items: {
    questions?: Record<string, import("./lab").Question>;
    label: string;
    aliases?: string[];
    code: string;
    zone: string;
    hours: number;
    department: string;
  }[];
};
export type AdminStaff = {
  account: string;
  role: string;
  dept: string | null;
  zone: string | null;
  open_cases: number;
  active: boolean;
};
export type AdminOverview = {
  pack: string;
  generated_at: string;
  totals: {
    cases: number;
    open: number;
    overdue: number;
    resolved: number;
    closed: number;
    restricted_total: number;
    restricted_open: number;
  };
  by_state: Record<string, number>;
  by_department: Record<string, number>;
  by_zone: Record<string, number>;
  departments: {
    code: string;
    zone: string;
    categories: string[];
    open_cases: number;
  }[];
  zones: string[];
  staff: AdminStaff[];
  staff_by_role: Record<string, number>;
  advisories: { total: number; active: number; verified: number };
};
type MfaChallenge = { mfa_required: true; challenge: string };
type Session = {
  account: string;
  role: string;
  dept?: string | null;
  zone?: string | null;
  token: string;
};
export type Radar = {
  level: "low" | "watch" | "high" | "overdue";
  score: number;
  department: string;
  category: string;
  target: string;
  trend: string;
};
export type RegionSummary = {
  radar?: Radar | null;
  staff_radar?: Radar | null;
  zone: string;
  headline?: Partial<Record<"en" | "mr" | "hi", string>>;
  active_advisories: number;
  verified_advisories: number;
  overdue_advisories: number;
  suppressed_aggregate_count: number;
  top_severity: string | null;
  next_eta: string | null;
  last_updated: string | null;
  categories?: string[];
  data_origin: "SYNTHETIC_DEMO";
};
export type RegionalAdvisory = {
  id: string;
  zone: string;
  department: string;
  category: string | null;
  title: string;
  body: string;
  translations?: Record<string, { title: string; body: string }>;
  severity: string;
  status: string;
  estimated_completion_at: string | null;
  eta_state: "ON_TRACK" | "OVERDUE" | "RESOLVED" | "UNKNOWN";
  verified: boolean;
  verified_by_role: string | null;
  verified_by_dept: string | null;
  verified_label: string | null;
  verified_at: string | null;
  audit_ref: string | null;
  confirm_fixed_count: number;
  confirm_active_count: number;
  my_vote: string | null;
  version: number;
  updated: string | null;
};
export type RegionCluster = {
  category: string;
  label: string;
  count: number;
  status_summary: string;
  earliest_demo_sla?: string | null;
  latest_demo_sla?: string | null;
  suppressed_below_k?: boolean;
};
export type PinCluster = {
  zone: string;
  category: string;
  label: string;
  lat: number;
  lon: number;
  count: number;
  status_summary: string;
  precision: "snapped";
  suppressed_below_k: false;
};
export type RegionDetail = {
  zone: string;
  advisories: RegionalAdvisory[];
  clusters: RegionCluster[];
  last_sync: string;
  next_eta?: string | null;
  verified_count?: number;
  suppressed_below_k?: boolean;
  pins?: PinCluster[];
  suppressed_pins_below_k?: boolean;
  data_origin?: string;
  offline?: boolean;
};
export type NewsItem = {
  estimated_completion_at?: string;
  confirm_fixed_count?: number;
  confirm_active_count?: number;
  id: string;
  source_kind: "advisory" | "local_news";
  source_label: "Officer-verified" | "Local news" | string;
  source_name: string;
  source_url: string | null;
  title: string;
  summary?: string;
  snippet?: string;
  published_at: string | null;
  expires_at?: string | null;
  verified: boolean;
  synthetic: boolean;
  zone: string | null;
  category: string | null;
  lang: string;
  status: string;
  severity?: string;
  version?: number | null;
};
export type RegionNews = {
  zone: string;
  lang: string;
  category: string | null;
  items: NewsItem[];
  data_origin: "SYNTHETIC_DEMO" | "CIVIC_RECORDS";
};
export type MatchCandidate = {
  kind: "case" | "own_case" | "advisory" | "article";
  id: string;
  ref?: string;
  advisory_id?: string;
  article_id?: string;
  zone: string;
  category: string | null;
  state: string;
  summary: string;
  similarity: number;
  reason: string;
  own: boolean;
  created: string | null;
};
export type VisionSuggestion = {
  suggested_category: string;
  summary: string;
  extracted_text: string;
  urgency_hint: "low" | "normal" | "high" | "unknown";
  hazard_flags: string[];
  confidence: number;
  risky: boolean;
  synthetic: true;
};
export type AnalyzedPhoto = {
  id: string;
  provider: "off" | "ocr_space" | "gemini" | string;
  cached: boolean;
  model?: string | null;
  risky?: boolean;
  suggestion: VisionSuggestion | null;
  draft?: Chat;
  missing?: string[];
  prompt?: string | null;
  matches?: MatchCandidate[];
};
export type ModelStatus = {
  vision_provider: string;
  vision_active: string;
  gemini_configured: boolean;
  ocr: boolean;
  news_feed_enabled: boolean;
  [key: string]: unknown;
};
export type PublishBody = {
  title_en: string;
  title_mr: string;
  title_hi: string;
  body_en: string;
  body_mr: string;
  body_hi: string;
  severity: string;
  status: string;
  category?: string | null;
  incident_id?: string | null;
  estimated_completion_at?: string | null;
  published?: boolean;
};
export type VerifyBody = {
  version: number;
  status?: string;
  estimated_completion_at?: string | null;
  body_en?: string;
  body_mr?: string;
  body_hi?: string;
};
export type Vault = {
  load: (a: string) => Promise<string | null>;
  write: (a: string, value: string | null) => Promise<void>;
};
type Operation = {
  local: string;
  account: string;
  seq: number;
  created: string;
  kind: "submit" | "dispute";
  confirm: true;
  pack: string;
  operation: string;
  version: number;
  ref?: string;
  draft?: Draft & { version: number };
};
type Pending = {
  op: Operation;
  status: "pending" | "syncing" | "failed" | "conflict";
  attempts: number;
  retry: number;
};
type Follow = Pick<Ticket, "ref" | "zone" | "state" | "category"> & {
  episode: number;
  can_signal: boolean;
};
type Match = {
  ref: string;
  count: number | null;
  version: number;
  created: string;
};
import qrcode from "qrcode-generator";

export function trackingTarget(url: string) {
  const [main, hash = ""] = url.split("#");
  const query = new URLSearchParams(main.split("?")[1] ?? "");
  const fragment = new URLSearchParams(hash);
  const ref = (query.get("ref") ?? fragment.get("ref") ?? "").toUpperCase();
  const lang = query.get("lang") ?? fragment.get("lang");
  return {
    ref: /^CR-[A-F0-9]{16}$/.test(ref) ? ref : "",
    lang: lang === "hi" || lang === "mr" ? lang : "en",
  } as const;
}
export function trackingLink(
  ref: string,
  lang: string,
  site = "http://127.0.0.1:4173/app/",
) {
  const url = new URL(site || "http://127.0.0.1:4173/app/");
  if (!/^https?:$/.test(url.protocol) || !/^CR-[A-F0-9]{16}$/.test(ref))
    throw Error("Invalid tracking link");
  const safeLang = ["en", "mr", "hi"].includes(lang) ? lang : "en";
  return url.origin + "/app/?ref=" + ref + "&lang=" + safeLang;
}
export function trackingQR(link: string) {
  const code = qrcode(0, "M");
  code.addData(link);
  code.make();
  return code.createSvgTag(6);
}
export function notificationKind(e: Activity) {
  switch (e.kind) {
    case "message.delta":
      return e.payload.sender !== "citizen" ? "botReply" : null;
    case "case.message":
      return ["officer", "reviewer", "supervisor", "admin", "staff"].includes(
        e.payload.sender ?? "",
      )
        ? "replied"
        : null;
    case "receipt":
      if (
        e.payload.kind === "delay_update" ||
        e.payload.kind === "admin_review"
      )
        return e.payload.kind;
      if (e.payload.recipient === "reviewer" && e.payload.kind !== "pre_breach")
        return "protectedDelay";
      return slaSteps.find((step) => step === e.payload.kind) ?? null;
    case "case.escalated":
      return "escalated";
    case "status":
      return e.payload.state === "RESOLVED"
        ? "resolved"
        : e.payload.state === "REOPENED"
          ? "reopened"
          : null;
    default:
      return null;
  }
}

declare global {
  interface Window {
    __sseLive?: boolean;
  }
}
export function subscribeEvents(
  base: string,
  token: string,
  after: number,
  onEvent: (e: Activity) => void,
  onLive?: (live: boolean) => void,
) {
  if (typeof document === "undefined" || typeof ReadableStream === "undefined")
    return () => {};
  let stopped = false,
    delay = 500;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController;
  function status(live: boolean) {
    window.__sseLive = live;
    onLive?.(live);
  }
  async function listen() {
    controller = new AbortController();
    // The server sends a heartbeat every second, including on idle chats.
    let timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(
        base + "/api/v1/events/stream?after=" + after,
        {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "text/event-stream",
          },
          signal: controller.signal,
        },
      );
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("text/event-stream")
      )
        throw Error("Stream unavailable");
      if (!response.body?.getReader) return;
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "";
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done || stopped) break;
        clearTimeout(timeout);
        timeout = setTimeout(() => controller.abort(), 6000);
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop()!;
        for (const frame of frames) {
          const lines = frame.split(/\r?\n/);
          const id = Number(lines.find((x) => x.startsWith("id:"))?.slice(3));
          const data = lines
            .filter((x) => x.startsWith("data:"))
            .map((x) => x.slice(5))
            .join("\n");
          if (!data) continue;
          const event: Activity = JSON.parse(data);
          if (!Number.isSafeInteger(id) || event.seq !== id)
            throw Error("Invalid event sequence");
          if (id > after) {
            onEvent(event);
            after = id;
          }
        }
        status(true);
        delay = 500;
      }
    } catch {
      /* Polling takes over until the next successful connection. */
    } finally {
      clearTimeout(timeout);
      controller.abort();
      if (!stopped) status(false);
    }
    if (!stopped) {
      reconnect = setTimeout(listen, delay);
      delay = Math.min(delay * 2, 30000);
    }
  }
  void listen();
  return () => {
    stopped = true;
    clearTimeout(reconnect);
    controller.abort();
    status(false);
  };
}

type Cache = {
  readSeq: Record<string, number>;
  following?: Follow[];
  stamp: number;
  catalog?: Catalog;
  cases: Ticket[];
  pending: Pending[];
  local: Chat[];
  events: Activity[];
  audio?: { base64: string; mime: string };
  regions?: RegionSummary[];
  region?: RegionDetail | null;
  regionsAt?: number;
  voiceOut?: boolean;
  models?: ModelStatus;
  vision?: {
    chat: string;
    upload: string;
    provider: string;
    model?: string | null;
    suggestion: VisionSuggestion;
  } | null;
};
const empty = (): Cache => ({
  readSeq: {},
  stamp: 0,
  cases: [],
  pending: [],
  local: [],
  events: [],
  regions: [],
  region: null,
  regionsAt: 0,
  voiceOut: false,
});
export function fields(d: Partial<Draft>): Draft {
  return {
    ...(d.selected_services ? { selected_services: d.selected_services } : {}),
    ...(d.answers ? { answers: d.answers } : {}),
    ...(d.assisted ? { assisted: d.assisted } : {}),
    description: d.description ?? "",
    category: d.category ?? "",
    zone: d.zone ?? "",
    affected: d.affected ?? null,
    urgency: d.urgency ?? "unknown",
    consent: d.consent ?? false,
    ...(d.lat != null ? { lat: d.lat } : {}),
    ...(d.lon != null ? { lon: d.lon } : {}),
    ...(d.locality ? { locality: d.locality } : {}),
    ...(d.location_precision
      ? { location_precision: d.location_precision }
      : {}),
  };
}
function starter(text: string) {
  return /^(?:(?:(?:(?:i |we )?(?:want to |need to |wanna |would like to )?(?:report(?:ing)?|file|submit|register|raise)|there is|i have)\s*)?(?:(?:one|a|an|my|this|the) )?(?:issue|problem|complaint|report|photo|image|picture))$|^(?:तक्रार|समस्या|शिकायत|एक समस्या|हा फोटो|यह फ़ोटो)(?: आहे| है)?$/iu.test(
    text.trim().replace(/[.!?।]+$/, ""),
  );
}
function suggestion(text: string, catalog?: Catalog) {
  // Use only an unambiguous match from the synchronized catalogue.
  const normalized = text.toLowerCase();
  const matches = new Set(
    catalog?.items
      .filter((item) =>
        [item.label, item.code, ...(item.aliases ?? [])].some((label) => {
          if (!label) return false;
          const term = label.toLowerCase();
          return (
            normalized.split(/[^ऀ-ॿa-z0-9]+/).includes(term) ||
            (term.includes(" ") && normalized.includes(term))
          );
        }),
      )
      .map((item) => item.code),
  );
  const category = matches.size === 1 ? Array.from(matches)[0] : "";
  return fields({
    description: starter(text) ? "" : text,
    category,
    zone: catalog?.items.find((i) =>
      text.toLowerCase().includes(i.zone.toLowerCase()),
    )?.zone,
  });
}
export function useChat(base: string, uuid: () => string, vault?: Vault) {
  const [thumbnail, setThumbnail] = useState<{ id: string; uri: string }>();
  const [challenge, setChallenge] = useState<string>();
  const [otp, setOtp] = useState("");
  const [auth, login] = useState<Session>(),
    [remote, setRemote] = useState<Chat[]>([]),
    [chat, setChat] = useState(""),
    [error, fail] = useState(""),
    [errorCode, setErrorCode] = useState<string>(),
    [busy, wait] = useState(false),
    [online, connect] = useState(true),
    [text, type] = useState(""),
    [secure, protect] = useState(false),
    [snapshot, render] = useState(empty);
  const paused = useRef(false);
  function simulateOffline() {
    if (!catalog?.lab || auth?.role !== "citizen") return;
    paused.current = !paused.current;
    connect(!paused.current);
    if (!paused.current) void sync();
  }
  const cache = useRef(snapshot),
    user = useRef<Session | undefined>(undefined),
    writing = useRef(Promise.resolve()),
    ready = useRef(false),
    polling = useRef(false),
    refreshSequence = useRef(0);
  const { pending, local, cases, events, catalog, stamp } = snapshot;
  const history = [
    ...local,
    ...remote.filter((h) => !local.some((l) => l.chat === h.chat)),
  ];
  const current = history.find((h) => h.chat === chat),
    ticket = cases.find((t) => t.chat === chat);
  const isLocal = local.some((h) => h.chat === chat);
  function update(diff: Partial<Cache>) {
    if (!auth || auth !== user.current) return;
    const value = { ...cache.current, ...diff };
    render((cache.current = value));
    if (vault && auth.role === "citizen") {
      writing.current = writing.current
        .then(() => vault.write(auth.account, JSON.stringify(value)))
        .catch(() => {
          if (user.current === auth) protect(false);
        });
    }
  }
  function markRead(id: string) {
    const { events, readSeq } = cache.current;
    const seq =
      events
        .slice()
        .reverse()
        .find((e) => e.chat === id)?.seq ?? 0;
    if (id && seq > (readSeq[id] ?? 0))
      update({ readSeq: { ...readSeq, [id]: seq } });
  }
  function select(id: string) {
    markRead(id);
    setChat(id);
  }
  useEffect(() => {
    const focused = () => markRead(chat);
    focused();
    if (typeof document === "undefined") return;
    window.addEventListener("focus", focused);
    return () => window.removeEventListener("focus", focused);
  }, [chat, events, auth]);
  const [caseAlert, setCaseAlert] = useState<Activity>();
  const newestAlert = events
    .filter(
      (e) =>
        e.kind === "case.alert" ||
        (e.kind === "task.ready" && !!e.payload.text) ||
        e.kind === "hotspot.report",
    )
    .at(-1);
  useEffect(() => {
    setCaseAlert(undefined);
    if (
      !auth ||
      !newestAlert ||
      (!newestAlert.payload.text && newestAlert.kind !== "hotspot.report")
    )
      return;
    const remaining = Date.parse(newestAlert.at) + 10000 - Date.now();
    if (!(remaining > 0)) return;
    setCaseAlert(newestAlert);
    const timer = setTimeout(
      () => setCaseAlert(undefined),
      Math.min(10000, remaining),
    );
    return () => clearTimeout(timer);
  }, [newestAlert, auth]);
  const unread =
    auth?.role === "citizen"
      ? events.filter(
          (e) =>
            e.chat &&
            e.chat !== chat &&
            e.seq > (snapshot.readSeq[e.chat] ?? 0) &&
            notificationKind(e),
        )
      : [];
  function logout(clear = true) {
    setThumbnail(undefined);
    const old = user.current;
    refreshSequence.current++;
    latestRegion.current++;
    polling.current = false;
    confirmKey.current = null;
    streamed.current = { live: false, dirty: false, region: false };
    fail("");
    setErrorCode(undefined);
    wait(false);
    paused.current = false;
    connect(true);
    ready.current = false;
    user.current = undefined;
    setChallenge(undefined);
    setOtp("");
    login(undefined);
    render((cache.current = empty()));
    setRemote([]);
    select("");
    type("");
    protect(false);
    if (old && vault && clear)
      writing.current = writing.current
        .then(() => vault.write(old.account, null))
        .catch(() => {});
  }
  async function request<T>(
    path: string,
    data?: object,
    method = data ? "POST" : "GET",
  ): Promise<T> {
    if (paused.current) throw Error("Offline");
    const form = data instanceof FormData;
    const controller = new AbortController(),
      timer = setTimeout(
        () => controller.abort(),
        /audio|ocr|messages|analyze/.test(path) ? 90000 : 12000,
      );
    try {
      const response = await fetch(base + "/api/v1/" + path, {
        method,
        signal: controller.signal,
        headers: {
          ...(auth ? { Authorization: "Bearer " + auth.token } : {}),
          ...(!form && data ? { "Content-Type": "application/json" } : {}),
        },
        body: form ? data : data ? JSON.stringify(data) : undefined,
      });
      if (auth && auth !== user.current) throw Error("Session changed");
      if (response.status === 401 && auth) logout(false);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw Object.assign(new Error(body.detail || "Unavailable"), {
          status: response.status,
          code: body.code,
        });
      }
      const result: T = await response.json();
      if (auth && auth !== user.current) throw Error("Session changed");
      return result;
    } finally {
      clearTimeout(timer);
    }
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    setErrorCode(undefined);
    try {
      await fn();
    } catch (e) {
      if (auth && user.current !== auth) return;
      if (e instanceof Error && "code" in e && typeof e.code === "string")
        setErrorCode(e.code);
      fail(e instanceof Error ? e.message : "Unavailable");
    } finally {
      if (!auth || auth === user.current) wait(false);
    }
  }
  async function refresh() {
    if (!auth || auth !== user.current) return;
    const sequence = ++refreshSequence.current;
    const staff = auth?.role !== "citizen";
    const [h, c, k, following] = await Promise.all([
      request<Chat[]>("intake/sessions"),
      auth?.role === "local_leader"
        ? []
        : request<Ticket[]>(
            staff
              ? auth.role === "district"
                ? "officer/queue?live=true"
                : "officer/queue"
              : "grievances",
          ),
      request<Catalog>("catalog"),
      staff ? [] : request<Follow[]>("following"),
    ]);
    if (auth !== user.current || sequence !== refreshSequence.current) return;
    setRemote(h);
    update({
      following,
      cases: staff
        ? c.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
        : c,
      catalog: k,
      stamp: Date.now(),
    });
  }
  const latestRegions = useRef(0);
  async function refreshRegions(silent = false) {
    const sequence = ++latestRegions.current;
    try {
      const rows = await request<RegionSummary[]>("regions");
      if (auth !== user.current || sequence !== latestRegions.current) return;
      update({ regions: rows, regionsAt: Date.now() });
    } catch (e) {
      if (silent || cache.current.regions?.length) return;
      throw e;
    }
  }
  const latestRegion = useRef(0);
  async function fetchRegion(zone: string) {
    const sequence = ++latestRegion.current;
    const detail = await request<RegionDetail>(
      "regions/" + encodeURIComponent(zone),
    );
    if (auth !== user.current || sequence !== latestRegion.current) return;
    update({ region: { ...detail, offline: false } });
  }
  function loadRegions() {
    return run(() => refreshRegions());
  }
  function loadRegion(zone: string) {
    return run(async () => {
      try {
        await fetchRegion(zone);
      } catch (e) {
        const cached = cache.current.region;
        if (cached && cached.zone === zone) {
          update({ region: { ...cached, offline: true } });
          return;
        }
        throw e;
      }
    });
  }
  function voteAdvisory(
    zone: string,
    id: string,
    vote: "STILL_ACTIVE" | "FIXED_CONFIRMED",
  ) {
    return run(async () => {
      await request(
        "regions/" +
          encodeURIComponent(zone) +
          "/advisories/" +
          id +
          "/feedback",
        { vote, operation: uuid() },
      );
      await fetchRegion(zone);
      await refreshRegions(true);
    });
  }
  async function publishAdvisory(zone: string, body: PublishBody) {
    let saved = false;
    await run(async () => {
      await request("regions/" + encodeURIComponent(zone) + "/advisories", {
        ...body,
        confirm: true,
        operation: uuid(),
      });
      saved = true;
      await fetchRegion(zone);
      await refreshRegions(true);
    });
    return saved;
  }
  async function verifyAdvisory(zone: string, id: string, body: VerifyBody) {
    let saved = false;
    await run(async () => {
      await request(
        "regions/" + encodeURIComponent(zone) + "/advisories/" + id + "/verify",
        { ...body, confirm: true, operation: uuid() },
      );
      saved = true;
      await fetchRegion(zone);
      await refreshRegions(true);
    });
    return saved;
  }
  function regionPrompt(
    zone: string,
    mode: "ask" | "report",
    lang: "mr" | "hi" | "en" = "en",
  ) {
    return run(async () => {
      const h = await request<{ chat: string }>("intake/sessions", {});
      select(h.chat);
      const text =
        mode === "ask"
          ? {
              en: `What is going on in ${zone}?`,
              mr: `${zone} मध्ये काय चालू आहे?`,
              hi: `${zone} में क्या चल रहा है?`,
            }[lang]
          : {
              en: `Problem in ${zone}`,
              mr: `${zone} मध्ये समस्या आहे`,
              hi: `${zone} में समस्या है`,
            }[lang];
      await request("intake/sessions/" + h.chat + "/messages", {
        text,
        version: 0,
      });
      type("");
      await refresh();
      await sync();
    });
  }
  const streamed = useRef({ live: false, dirty: false, region: false });
  function merge(batch: Activity[]) {
    const existing = cache.current.events;
    const cursor = existing.at(-1)?.seq ?? 0;
    const fresh = batch.filter((e) => e.seq > cursor);
    if (fresh.length) update({ events: [...existing, ...fresh].slice(-1000) });
  }
  async function sync(background = false) {
    if (!auth || auth !== user.current || !ready.current || polling.current)
      return;
    polling.current = true;
    try {
      const hadEvents = cache.current.events.length > 0;
      const after = cache.current.events.at(-1)?.seq ?? 0;
      let batch =
        background && streamed.current.live
          ? []
          : await request<Activity[]>("events?after=" + after);
      // Catch up a fresh installation or polling fallback quickly instead of
      // lagging one 100-event page per poll interval.
      let pageLength = batch.length;
      for (let page = 1; page < 20 && pageLength === 100; page++) {
        const cursor = batch.at(-1)?.seq ?? after;
        if (cursor <= after) break;
        const next = await request<Activity[]>("events?after=" + cursor);
        if (!next.length) break;
        batch = batch.concat(next);
        pageLength = next.length;
        if (user.current !== auth) return;
      }
      if (user.current !== auth) return;
      merge(batch);
      if (!hadEvents && batch.length) {
        // A fresh device/session replaying history should not surface the
        // entire back-catalogue of old replies as unread notifications.
        const seen = { ...cache.current.readSeq };
        for (const event of cache.current.events) {
          if (event.chat && event.seq > (seen[event.chat] ?? 0))
            seen[event.chat] = event.seq;
        }
        update({ readSeq: seen });
      }
      const { dirty, region } = streamed.current;
      streamed.current.dirty = streamed.current.region = false;
      if (
        region ||
        batch.some((e) => e.kind === "region.advisory") ||
        Date.now() - (cache.current.regionsAt ?? 0) > 60000
      ) {
        // Officer published/verified an advisory: refresh any region view.
        try {
          await refreshRegions(true);
          if (cache.current.region?.zone)
            await fetchRegion(cache.current.region.zone);
        } catch {
          /* transient; next poll retries */
        }
      }
      if (paused.current) return;
      connect(true);
      let changed = false;
      for (const item of cache.current.pending) {
        if (
          item.op.account !== auth.account ||
          item.status === "conflict" ||
          item.retry > Date.now() ||
          user.current !== auth
        )
          continue;
        const patch = (change: Partial<Pending>) =>
          update({
            pending: cache.current.pending.map((x) =>
              x.op.operation === item.op.operation ? { ...x, ...change } : x,
            ),
          });
        patch({ status: "syncing" });
        try {
          const done = await request<Ticket>("sync/push", item.op);
          changed = true;
          update({
            pending: cache.current.pending.filter(
              (x) => x.op.operation !== item.op.operation,
            ),
            local: cache.current.local.filter((x) => x.chat !== item.op.local),
            cases: [
              done,
              ...cache.current.cases.filter((c) => c.ref !== done.ref),
            ],
          });
        } catch (e) {
          const status = e instanceof Error && "status" in e ? e.status : 0;
          patch({
            status: [403, 409, 422].includes(Number(status))
              ? "conflict"
              : "failed",
            attempts: item.attempts + 1,
            retry: Date.now() + Math.min(60000, 2000 * 2 ** item.attempts),
          });
        }
      }
      if (
        dirty ||
        changed ||
        batch.length ||
        Date.now() - cache.current.stamp > 15000 ||
        !cache.current.catalog ||
        (auth.role !== "citizen" && Date.now() - cache.current.stamp > 10000)
      )
        await refresh();
    } catch {
      if (user.current === auth) connect(false);
    } finally {
      if (auth === user.current) polling.current = false;
    }
  }
  useEffect(() => {
    if (!auth) return;
    let disposed = false;
    let cancel: (() => void) | undefined;
    streamed.current = { live: false, dirty: false, region: false };
    async function boot(s: Session) {
      await writing.current;
      if (vault && s.role === "citizen")
        try {
          const raw = await vault.load(s.account);
          if (user.current !== s) return;
          const stored: Cache = raw ? JSON.parse(raw) : empty();
          if (
            stored.pending.every((p) => p.op.account === s.account) &&
            Date.now() - stored.stamp < 7 * 86400000
          )
            render((cache.current = { ...empty(), ...stored }));
          protect(true);
        } catch {
          protect(false);
        }
      if (user.current === s) {
        ready.current = true;
        void fetch(base + "/health/models")
          .then((r) => (r.ok ? r.json() : null))
          .then((m) => {
            if (m && user.current === s) update({ models: m });
          })
          .catch(() => {});
        await Promise.all([sync(), refreshRegions(true)]);
        if (
          !disposed &&
          user.current === s &&
          typeof document !== "undefined"
        ) {
          cancel = subscribeEvents(
            base,
            s.token,
            cache.current.events.at(-1)?.seq ?? 0,
            (e) => {
              if (user.current !== s) return;
              merge([e]);
              streamed.current.dirty = true;
              if (e.kind === "region.advisory") streamed.current.region = true;
            },
            (live) => {
              if (user.current !== s) return;
              streamed.current.live = live;
            },
          );
        }
      }
    }
    void boot(auth);
    const timer = setInterval(() => void sync(true), 3000);
    return () => {
      disposed = true;
      cancel?.();
      clearInterval(timer);
    };
  }, [auth]);
  async function session() {
    if (chat && !ticket && !isLocal) return chat;
    const h = await request<{ chat: string }>("intake/sessions", {});
    select(h.chat);
    return h.chat;
  }
  function localDraft(d: Draft) {
    const id = isLocal ? chat : uuid();
    const entry = {
      chat: id,
      pack: catalog?.pack ?? "",
      draft: {
        ...d,
        missing: [
          !d.description.trim() && "description",
          !d.category && "category",
          !d.zone && "zone",
          d.urgency === "unknown" && "urgency",
          !d.affected && "affected",
        ].filter((key): key is string => !!key),
      },
      version: isLocal ? (current?.version ?? 0) + 1 : 1,
    };
    update({ local: [entry, ...local.filter((h) => h.chat !== id)] });
    select(id);
  }
  const sendText = (text: string) =>
    run(async () => {
      if (!online) {
        if (pending.some((p) => p.op.local === chat))
          throw Error("Start a new chat while this draft is pending");
        const next = suggestion(text, catalog);
        const base = isLocal && current ? fields(current.draft) : undefined;
        if (next.zone?.toLowerCase() === text.trim().toLowerCase())
          next.description = "";
        const count = /^[1-9]\d{0,5}$/.test(text.trim()) ? Number(text) : null;
        const merged = base
          ? {
              ...base,
              description: [
                starter(base.description) ? "" : base.description,
                count ? "" : next.description,
              ]
                .filter(Boolean)
                .join("\n")
                .slice(0, 2000),
              affected: count ?? base.affected,
              category: base.category || next.category,
              zone: base.zone || next.zone,
              lang: current?.draft.lang,
            }
          : next;
        localDraft(merged);
        type("");
        return;
      }
      const id = await session();
      await request("intake/sessions/" + id + "/messages", {
        text,
        version: id === chat ? (current?.version ?? 0) : 0,
      });
      type("");
      await refresh();
      await sync();
    });
  function answerLocation(pin: {
    zone: string;
    lat: number;
    lon: number;
    location_precision: "pin" | "gps";
    locality?: string;
  }) {
    return run(async () => {
      if (
        !current ||
        current.draft.missing?.[0] !== "zone" ||
        ticket ||
        pending.some((p) => p.op.local === chat)
      )
        return;
      if (isLocal) {
        localDraft({
          ...fields(current.draft),
          ...pin,
          lang: current.draft.lang,
        });
        return;
      }
      if (!online) throw Error("Reconnect to save the pin");
      await request("intake/sessions/" + chat + "/messages", {
        text: pin.zone,
        lat: pin.lat,
        lon: pin.lon,
        location_precision: pin.location_precision,
        locality: pin.locality?.trim() || undefined,
        lang: current.draft.lang,
        version: current.version,
      });
      await refresh();
      await sync();
    });
  }
  function answerChip(chip: {
    field: "category" | "zone" | "urgency" | "affected";
    value: string;
    text: string;
  }) {
    if (online && !isLocal) return sendText(chip.text);
    return run(async () => {
      if (
        !current ||
        current.draft.missing?.[0] !== chip.field ||
        pending.some((p) => p.op.local === chat)
      )
        return;
      const d = fields(current.draft);
      if (chip.field === "affected") d.affected = Number(chip.value);
      else d[chip.field] = chip.value;
      localDraft({ ...d, lang: current.draft.lang });
    });
  }
  async function save(d: Draft) {
    let saved: Draft | undefined;
    await run(async () => {
      if (isLocal) {
        saved = fields(d);
        localDraft(saved);
        return;
      }
      const response = await request<Chat>(
        "intake/sessions/" + chat + "/draft",
        { ...fields(d), version: current?.version },
        "PUT",
      );
      await refresh();
      saved = fields(response.draft);
    });
    return saved;
  }
  function enqueue(kind: Operation["kind"]) {
    if (
      !auth ||
      !catalog ||
      (!current && !ticket) ||
      pending.some((x) => x.op.local === chat)
    )
      throw Error("Check pending drafts");
    const version = kind === "submit" ? current!.version : ticket!.version;
    const op: Operation = {
      account: auth.account,
      pack: kind === "submit" ? current!.pack : catalog.pack,
      created: new Date().toISOString(),
      local: chat,
      operation: uuid(),
      version,
      seq: Date.now(),
      confirm: true,
      kind,
      ...(kind === "submit"
        ? { draft: { ...fields(current!.draft), version } }
        : { ref: ticket!.ref }),
    };
    update({
      pending: [...pending, { op, status: "pending", attempts: 0, retry: 0 }],
    });
  }
  function confirm() {
    return run(async () => {
      if (isLocal) {
        enqueue("submit");
        await sync();
        return;
      }
      if (!online) throw Error("Reconnect to confirm this server draft");
      const key = current?.chat + ":" + current?.version;
      const op =
        confirmKey.current?.key === key ? confirmKey.current.id : uuid();
      confirmKey.current = { key, id: op };
      await request("intake/sessions/" + chat + "/confirm", {
        version: current?.version,
        confirm: true,
        operation: op,
      });
      await refresh();
      await sync();
    });
  }
  const confirmKey = useRef<{ key: string; id: string } | null>(null);
  function action(
    t: Ticket,
    kind: "review" | "link" | "reopen" | "dispute" | "confirm-resolution",
  ) {
    return run(async () => {
      if (!online && kind === "dispute") {
        enqueue("dispute");
        return;
      }
      await request(
        (kind === "reopen" || kind === "link" || kind === "review"
          ? "officer/"
          : "grievances/") +
          t.ref +
          "/" +
          kind,
        { version: t.version, confirm: true, operation: uuid() },
      );
      await refresh();
      await sync();
    });
  }
  async function smart(
    id: string,
    source: "voice" | "photo",
    value: string,
    lang?: "en" | "mr" | "hi",
    sourceVersion?: number,
  ) {
    const input = value.trim().slice(0, 2000);
    if (input.length < 2)
      throw Error(
        "No readable text. Describe the issue or record a voice report.",
      );
    await request("intake/sessions/" + id + "/messages", {
      text: input,
      smart: source,
      ...(lang ? { lang } : {}),
      version: sourceVersion ?? (id === chat ? (current?.version ?? 0) : 0),
    });
    type("");
    await refresh();
    await sync();
  }
  async function photoReport(id: string, uploadId: string) {
    const result = await request<{ text: string; version?: number }>(
      "intake/sessions/" + id + "/evidence/" + uploadId + "/ocr",
      { consent: true },
    );
    await smart(id, "photo", result.text, undefined, result.version);
  }
  async function transcribeVoice(
    file: Blob,
    id?: string,
    lang?: Draft["lang"],
    problem = false,
  ) {
    const data = new FormData();
    // Expo File exposes URI via a getter. React Native needs explicit multipart fields.
    if ("uri" in file && typeof file.uri === "string") {
      const mobileForm = data as unknown as {
        append: (
          key: string,
          value: { uri: string; name: string; type: string },
        ) => void;
      };
      mobileForm.append("file", {
        uri: file.uri,
        name: "answer.m4a",
        type: "audio/mp4",
      });
    } else data.append("file", file);
    return request<{ transcript: string; language?: string }>(
      (id ? "intake/sessions/" + id : "helpline") +
        "/audio?consent=true" +
        (lang ? "&lang=" + lang : "") +
        (problem ? "&problem=true" : ""),
      data,
    );
  }
  function voice(file: Blob) {
    let ok = false;
    return run(async () => {
      const id = await session();
      const heard = await transcribeVoice(file, id);
      const hint = (heard.language || "").slice(0, 2).toLowerCase();
      await smart(
        id,
        "voice",
        heard.transcript,
        hint === "mr" || hint === "hi" || hint === "en" ? hint : undefined,
      );
      update({ audio: undefined });
      ok = true;
    }).then(() => ok);
  }
  async function upload(
    base64: string,
    digest: string,
    mime: string,
    size: number,
    lang?: Draft["lang"],
    photo_gps?: { lat: number; lon: number },
  ) {
    if (isLocal) throw Error("Sync this draft before uploading evidence");
    const id = await session();
    let offset = 0;
    type Receipt = {
      id: string;
      offset: number;
      complete: boolean;
      draft?: Chat;
      geotag?: { lat: number; lon: number; zone: string } | null;
    };
    let done: Receipt | undefined;
    while (offset < size) {
      const chunk = base64.slice((offset / 3) * 4, (offset / 3) * 4 + 256000);
      done = await request<Receipt>(
        "intake/sessions/" + id + "/evidence",
        {
          digest,
          size,
          offset,
          mime,
          data: chunk,
          consent: true,
          lang,
          photo_gps,
        },
        "PUT",
      );
      if (done.offset <= offset) throw Error("Upload stalled");
      offset = done.offset;
    }
    if (!done?.complete) throw Error("Upload incomplete");
    const saved = done.draft;
    if (saved)
      setRemote((previous) =>
        previous.some((h) => h.chat === id && h.version > saved.version)
          ? previous
          : [saved, ...previous.filter((h) => h.chat !== id)],
      );
    else await refresh();
    await sync();
    return { ...done, chat: id };
  }
  function resolveConflict(id: string) {
    update({ pending: pending.filter((x) => x.op.local !== id) });
    select(id);
  }
  function threadBase(ref: string) {
    const scope = auth?.role === "citizen" ? "grievances/" : "officer/";
    return scope + encodeURIComponent(ref);
  }
  function getThread(ref: string) {
    return request<CaseThreadState>(threadBase(ref) + "/messages");
  }
  function sendThreadMessage(ref: string, text: string) {
    return request<CaseMessage>(threadBase(ref) + "/messages", {
      text,
      operation: uuid(),
    });
  }
  function requestCallback(ref: string, note: string) {
    return request<CaseMessage>(
      "officer/" + encodeURIComponent(ref) + "/callback-request",
      { note, operation: uuid() },
    );
  }
  function shareCallback(ref: string, contact: string) {
    return request<CallbackReceipt>(
      "grievances/" + encodeURIComponent(ref) + "/callback-consent",
      { contact, consent: true, operation: uuid() },
    );
  }
  function revokeCallback(ref: string) {
    return request<CallbackReceipt>(
      "grievances/" + encodeURIComponent(ref) + "/callback-revoke",
      { operation: uuid() },
    );
  }
  function viewCallback(ref: string) {
    return request<CallbackContact>(
      "officer/" + encodeURIComponent(ref) + "/callback-contact",
      {},
    );
  }
  function escalateCase(ref: string, note = "") {
    return request<CaseMessage>(
      "grievances/" + encodeURIComponent(ref) + "/escalate",
      { note, operation: uuid() },
    );
  }
  return {
    auth,
    history: history.filter(
      (h) =>
        h.chat === chat ||
        local.includes(h) ||
        cases.some((r) => r.chat === h.chat) ||
        h.draft.zone ||
        h.draft.category ||
        (h.draft.description && !starter(h.draft.description)) ||
        events.some(
          (e) =>
            e.chat === h.chat &&
            (e.kind === "evidence" ||
              e.kind === "region_status" ||
              (e.kind === "message.delta" &&
                !["report", "rules-v1"].includes(e.payload.mode ?? ""))),
        ),
    ),
    chat,
    select,
    markRead,
    unread,
    caseAlert,
    events,
    cases,
    catalog,
    error,
    errorCode,
    busy,
    simulateOffline,
    simulated: paused.current,
    online,
    text,
    type,
    fail,
    run,
    current,
    ticket,
    transfer: (r: Ticket, department: string, category: string) =>
      request<Ticket>("admin/cases/" + r.ref + "/transfer", {
        version: r.version,
        operation: uuid(),
        confirm: true,
        department,
        category,
      }),
    send: () => sendText(text),
    sendText,
    answerChip,
    answerLocation,
    confirm,
    save,
    voice,
    transcribeAnswer: (file: Blob, lang?: Draft["lang"], problem = false) =>
      transcribeVoice(file, undefined, lang, problem),
    openCallDraft: (entry: Chat) => {
      if (!user.current) return;
      refreshSequence.current++;
      streamed.current.dirty = true;
      setRemote((existing) => [
        entry,
        ...existing.filter((item) => item.chat !== entry.chat),
      ]);
      select(entry.chat);
      type("");
    },
    photoReport,
    following: snapshot.following ?? [],
    signal: (f: Follow, signal: "active" | "fixed") =>
      run(async () => {
        await request("following/" + f.ref + "/signal", {
          signal,
          episode: f.episode,
        });
        await refresh();
      }),
    join: (match: Match) =>
      run(async () => {
        await request("intake/sessions/" + chat + "/join", {
          ref: match.ref,
          version: match.version,
          confirm: true,
          operation: uuid(),
        });
        select("");
        await refresh();
        await sync();
      }),
    slaAction: (
      r: Ticket,
      action: "delay" | "administrative-review" | "acknowledge",
      plan?: { reason: DelayReason; target: string },
    ) =>
      run(async () => {
        const scope = action === "acknowledge" ? "supervisor" : "officer";
        await request(scope + "/" + r.ref + "/" + action, {
          version: r.version,
          confirm: true,
          operation: uuid(),
          ...(plan ? { ...plan, step: r.sla?.step } : {}),
        });
        await refresh();
      }),
    estimate: (r: Ticket, target: Date) =>
      run(async () => {
        await request("officer/" + r.ref + "/eta", {
          version: r.version,
          target: target.toISOString(),
          confirm: true,
          operation: uuid(),
        });
        await refresh();
      }),
    complete: async (
      r: Ticket,
      photo: string,
      tag?: import("@civic/design/mapTiles").GeoTag,
      note?: string,
    ) => {
      await request("officer/" + r.ref + "/complete", {
        photo,
        note,
        ...tag,
        version: r.version,
        confirm: true,
        operation: uuid(),
      });
      await refresh();
    },
    request,
    refresh,
    logout,
    session,
    stamp,
    isLocal,
    secure,
    pending,
    sync,
    action,
    resolveConflict,
    upload,
    getThread,
    sendThreadMessage,
    requestCallback,
    shareCallback,
    revokeCallback,
    viewCallback,
    escalateCase,
    news: (
      zone: string,
      lang: string,
      category?: string | null,
      offset = 0,
      source?: string,
    ) =>
      request<RegionNews>(
        "regions/" +
          encodeURIComponent(zone) +
          "/news?lang=" +
          encodeURIComponent(lang) +
          "&offset=" +
          offset +
          (source ? "&source_kind=" + encodeURIComponent(source) : "") +
          (category ? "&category=" + encodeURIComponent(category) : ""),
      ),
    analyzePhoto: async (chatId: string, uploadId: string) => {
      try {
        return await request<AnalyzedPhoto>(
          "intake/sessions/" +
            encodeURIComponent(chatId) +
            "/evidence/" +
            encodeURIComponent(uploadId) +
            "/analyze",
          { consent: true },
        );
      } finally {
        if (auth === user.current)
          void fetch(base + "/health/models")
            .then((r) => (r.ok ? r.json() : null))
            .then((m) => {
              if (m && auth === user.current) update({ models: m });
            })
            .catch(() => {});
      }
    },
    thumbnail:
      thumbnail?.id === snapshot.vision?.upload ? thumbnail?.uri : undefined,
    setThumbnail,
    vision: snapshot.vision ?? null,
    setVision: (vision: Cache["vision"]) => {
      if (!vision) setThumbnail(undefined);
      update({ vision });
    },
    models: snapshot.models,
    appendOwn: async (ref: string, text: string) => {
      let saved = false;
      await run(async () => {
        await request("grievances/" + encodeURIComponent(ref) + "/append", {
          text,
          operation: uuid(),
        });
        saved = true;
        await sync();
      });
      return saved;
    },
    appendPublic: async (match: MatchCandidate, text: string) => {
      let saved = false;
      await run(async () => {
        await request("intake/sessions/" + chat + "/append", {
          target_kind: match.kind === "advisory" ? "advisory" : "case",
          target_id:
            match.kind === "advisory"
              ? (match.advisory_id ?? match.id)
              : (match.ref ?? match.id),
          text,
          version: current?.version ?? 0,
          confirm: true,
          operation: uuid(),
        });
        saved = true;
        await refresh();
        await sync();
      });
      return saved;
    },
    regions: snapshot.regions ?? [],
    region: snapshot.region ?? null,
    regionsAt: snapshot.regionsAt ?? 0,
    loadRegions,
    loadRegion,
    voteAdvisory,
    publishAdvisory,
    verifyAdvisory,
    regionPrompt,
    audio: snapshot.audio,
    storeAudio: (audio?: Cache["audio"]) => update({ audio }),
    voiceOut: snapshot.voiceOut ?? false,
    setVoiceOut: (value: boolean) => update({ voiceOut: value }),
    mfaRequired: !!challenge,
    otp,
    enterOtp: (value: string) =>
      setOtp(value.replace(/[^0-9]/g, "").slice(0, 6)),
    cancelMfa: () => {
      if (busy) return;
      setChallenge(undefined);
      setOtp("");
      fail("");
    },
    verifyMfa: () =>
      run(async () => {
        if (!challenge || otp.length !== 6 || busy) return;
        setOtp("");
        try {
          const session = await request<Session>("auth/mfa", {
            challenge,
            code: otp,
          });
          setChallenge(undefined);
          user.current = session;
          login(session);
        } catch (e) {
          if (
            e instanceof Error &&
            ["MFA restart", "MFA unavailable"].includes(e.message)
          )
            setChallenge(undefined);
          if (e instanceof Error && "status" in e && e.status === 429)
            throw Error("Login throttled");
          throw e;
        }
      }),
    signin: (account: string, password: string, signup = false, repeat = "") =>
      run(async () => {
        if (
          signup &&
          (!/^[a-z][a-z0-9_-]{2,47}$/.test(account) ||
            password.length < 12 ||
            password.trim() !== password)
        )
          throw Error("Check your username and password");
        if (signup && repeat !== password)
          throw Error("Passwords do not match");
        const s = await request<Session | MfaChallenge>(
          signup ? "signup" : "auth",
          {
            account,
            password,
          },
        );
        if ("mfa_required" in s) {
          setChallenge(s.challenge);
          setOtp("");
          return;
        }
        user.current = s;
        login(s);
      }),
  };
}
export type Client = ReturnType<typeof useChat>;

export function useMatch(c: Client, enabled: boolean) {
  const [match, set] = useState<Match | null>(null);
  const version = c.current?.version;
  useEffect(() => {
    let active = true;
    set(null);
    if (
      enabled &&
      c.online &&
      !c.isLocal &&
      version &&
      !c.current?.draft.missing?.length
    )
      c.request<Match | null>("intake/sessions/" + c.chat + "/matches")
        .then((m) => {
          if (active && m?.version === version) set(m);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [c.chat, version, c.online, enabled, c.isLocal]);
  return enabled ? match : null;
}
export function useCandidates(c: Client, enabled: boolean) {
  const [rows, set] = useState<MatchCandidate[]>([]);
  const version = c.current?.version;
  useEffect(() => {
    let active = true;
    if (!enabled || !c.chat) {
      set([]);
      return;
    }
    const latest = c.events
      .slice()
      .reverse()
      .find(
        (e) =>
          e.chat === c.chat &&
          ["join_matches", "match_candidates"].includes(e.kind),
      );
    if (c.isLocal || !c.online) {
      set([]);
      return;
    }
    set(
      latest?.payload.version === version
        ? (latest?.payload.matches ?? [])
        : [],
    );
    c.request<MatchCandidate[]>("intake/sessions/" + c.chat + "/candidates")
      .then((m) => {
        if (active && Array.isArray(m)) set(m);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [c.chat, version, c.online, enabled, c.isLocal, c.events.at(-1)?.seq]);
  return enabled ? rows : [];
}
export type Step = {
  stage: string;
  role: string;
  department: string;
  at: string;
  audit: string;
  target?: string;
};
export type StaffPhoto = {
  ai_check?: PhotoCheck;
  id: string;
  jpeg: string;
  ocr?: string | null;
  hazard_flags?: string[];
};
export type Proof = {
  geotag?: {
    lat: number;
    lon: number;
    accuracy_m: number | null;
    location_source: string | null;
    captured_at: string | null;
    distance_to_case_m: number | null;
    geotag_mismatch: boolean;
  };
  before: string | null;
  after: string | null;
};
export function useTracker(c: Client, ref: string, version?: number) {
  const latest = c.events
    .slice()
    .reverse()
    .find(
      (e) =>
        e.payload.ref === ref &&
        ["following", "status", "receipt", "eta"].includes(e.kind),
    )?.seq;
  const [timeline, set] = useState<{ ref: string; rows: Step[] }>();
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    set(undefined);
    fail("");
    if (/^CR-[A-F0-9]{16}$/.test(ref))
      c.request<Step[]>("public/timeline/" + ref)
        .then((rows) => {
          if (active) set({ ref, rows });
        })
        .catch(() => {
          if (active) fail("Timeline unavailable or private");
        });
    return () => {
      active = false;
    };
  }, [ref, version, c.online, c.stamp, latest]);
  return { steps: timeline?.ref === ref ? timeline.rows : [], error };
}
export const radarPalette = {
  low: "#17846b",
  watch: "#d49b14",
  high: "#ee692a",
  overdue: "#c92848",
  unknown: "#758891",
} as const;
export function radarColor(r?: Radar | null) {
  return radarPalette[r?.level ?? "unknown"];
}
export function risk(r?: RegionSummary) {
  return r?.staff_radar ?? r?.radar;
}
export function rankedRisk(rows: RegionSummary[], zone: string) {
  const ranked = rows
    .filter((r) => risk(r) && (!zone || r.zone === zone))
    .sort((a, b) => {
      const x = risk(a)!,
        y = risk(b)!;
      const levels = ["low", "watch", "high", "overdue"];
      return (
        levels.indexOf(y.level) - levels.indexOf(x.level) ||
        y.score - x.score ||
        Date.parse(x.target) - Date.parse(y.target)
      );
    });
  const top = ranked[0],
    r = risk(top);
  return r && top ? { zone: top.zone, ...r } : null;
}

export function useDelay(c: Client, r: Ticket) {
  const [reason, setReason] = useState<DelayReason>();
  const [hours, setHours] = useState("");
  const role = c.auth?.role;
  const alert = r.sla;
  const valid = /^[1-9]\d{0,3}$/.test(hours);
  const submit = () => {
    if (reason && valid)
      void c.slaAction(r, "delay", {
        reason,
        target: new Date(Date.now() + Number(hours) * 3600000).toISOString(),
      });
  };
  return {
    reason,
    setReason,
    hours,
    setHours,
    submit,
    disabled: c.busy || !reason || !valid,
    edit:
      alert?.needs_update &&
      !r.oversight &&
      role !== "citizen" &&
      !["SUBMITTED", "TRIAGED"].includes(r.state),
    approve:
      alert?.needs_review &&
      !alert.needs_update &&
      (role === "district" || (role === "reviewer" && r.restricted)),
    acknowledge: role === "supervisor" && !alert?.acknowledged,
  };
}

export type QueueScope = {
  department?: string;
  zone?: string;
};

export function useQueue(c: Client, scope?: QueueScope) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    setSearch("");
    setFilter("all");
    setUrgency("");
  }, [c.auth?.account, scope?.department, scope?.zone]);
  const groups = [
    "all",
    "open",
    "assigned",
    "inReview",
    "working",
    "delayed",
    "waiting",
    "closed",
  ] as const;
  const state = (r: Ticket) =>
    r.state === "CLOSED"
      ? "closed"
      : r.state === "RESOLVED"
        ? "waiting"
        : r.state === "IN_PROGRESS"
          ? "working"
          : r.state === "ASSIGNED"
            ? "assigned"
            : r.state === "SUBMITTED"
              ? "open"
              : "inReview";
  const query = search.trim().toLowerCase();
  const labels = new Map(
    query ? c.catalog?.items.map((i) => [i.code, i.label]) : [],
  );
  const [urgency, setUrgency] = useState("");
  const scoped = c.cases.filter(
    (r) =>
      (!r.restricted || c.auth?.role === "reviewer") &&
      (!scope?.department || r.department === scope.department) &&
      (!scope?.zone || r.zone === scope.zone),
  );
  const matches = scoped
    .filter((r) => !urgency || r.urgency === urgency)
    .filter(
      (r) =>
        !query ||
        [
          r.ref,
          r.category,
          r.zone,
          r.location?.locality,
          labels.get(r.category),
          r.description,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query),
    );
  const includes = (r: Ticket, key: string) =>
    key === "active"
      ? !["RESOLVED", "CLOSED"].includes(r.state)
      : key === "delayed"
        ? !["RESOLVED", "CLOSED"].includes(r.state) &&
          ((!!r.sla && r.sla.step !== "pre_breach") ||
            Date.parse(r.deadline) < Date.now())
        : key === "all" || state(r) === key;
  const rows = matches.filter((r) => includes(r, filter));
  // Show the most urgent escalation first, preserving priority within each level.
  rows.sort(
    (a, b) =>
      (b.sla ? slaSteps.indexOf(b.sla.step) : -1) -
      (a.sla ? slaSteps.indexOf(a.sla.step) : -1),
  );
  const order = {
    open: 0,
    assigned: 0,
    inReview: 0,
    working: 0,
    waiting: 1,
    closed: 2,
  };
  if (filter === "all") rows.sort((a, b) => order[state(a)] - order[state(b)]);
  const tabs = groups.map((key) => ({
    key,
    count:
      key === "all"
        ? matches.length
        : matches.filter((r) => includes(r, key)).length,
  }));
  return {
    scoped,
    urgency,
    setUrgency,
    search,
    setSearch,
    filter,
    setFilter,
    tabs,
    rows,
  };
}

export function useAdminOverview(c: Client, enabled = true) {
  const [snapshot, set] = useState<{ account: string; data: AdminOverview }>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const account = enabled && c.auth?.role === "admin" ? c.auth.account : "";
  useEffect(() => {
    if (!account) {
      set(undefined);
      fail(false);
      return;
    }
    let live = true;
    c.request<AdminOverview>("admin/overview")
      .then((data) => {
        if (!data.departments.every((route) => Array.isArray(route.categories)))
          throw Error("Update the admin API");
        if (live) {
          set({ account, data });
          fail(false);
        }
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [account, c.stamp, attempt, c.online]);
  const data =
    snapshot?.account === account && snapshot.data.pack === c.catalog?.pack
      ? snapshot.data
      : undefined;
  return { data, failed, retry: () => retry((n) => n + 1) };
}

export function useCaseTransfer(
  c: Client,
  r: Ticket,
  data: AdminOverview,
  onSent: (department: string) => void,
) {
  const [department, select] = useState("");
  const [category, choose] = useState("");
  const routes = data.departments.filter(
    (route) =>
      route.zone === r.zone &&
      route.categories.some((code) => code !== r.category),
  );
  const categories =
    routes
      .find((route) => route.code === department)
      ?.categories.filter((code) => code !== r.category) ?? [];
  const team = data.staff.filter(
    (p) =>
      p.dept === department &&
      p.zone === r.zone &&
      ["officer", "supervisor", "reviewer"].includes(p.role),
  );
  const valid =
    categories.includes(category) &&
    !c.busy &&
    c.online &&
    c.auth?.role === "admin";
  return {
    department,
    category,
    routes,
    categories,
    team,
    valid,
    setDepartment: (code: string) => {
      select(code);
      choose("");
    },
    setCategory: choose,
    useHint: () => {
      if (r.route_hint) {
        select(r.route_hint.department);
        choose(r.route_hint.category);
      }
    },
    submit: () => {
      if (valid)
        void c.run(async () => {
          await c.transfer(r, department, category);
          onSent(department);
          await c.refresh();
        });
    },
  };
}
// Keep private photos in component memory only. Ignore stale results on case changes.
export function useProof(c: Client, r?: Ticket) {
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ id: string; photos?: Proof }>();
  const id =
    r && ["RESOLVED", "CLOSED"].includes(r.state)
      ? r.ref + "/" + r.version + "/" + attempt
      : "";
  useEffect(() => {
    let live = true;
    if (id && r)
      c.request<Proof>("grievances/" + r.ref + "/proof")
        .then((photos) => {
          if (live) set({ id, photos });
        })
        .catch(() => {
          if (live) set({ id });
        });
    else set(undefined);
    return () => {
      live = false;
    };
  }, [id, c.online]);
  const photos = id && result?.id === id ? result.photos : undefined;
  return {
    photos,
    loading: !!id && id !== result?.id,
    failed: !!id && result?.id === id && !photos,
    retry: () => retry((n) => n + 1),
  };
}

export type PassportEntry = {
  id: string;
  actor: string;
  at: string;
  reason: string;
  rationale: string;
  model: string;
  confidence: number | null;
  policy: string | null;
  outcome: string;
  receipt: string | null;
  evidence: string[];
  override: boolean;
  simulated: boolean;
  trace: string;
  seq: number;
  checksum: string;
  previous: string;
  run?: string;
  phraser?: string;
  synthesis_model?: string;
  branches: Record<string, boolean>;
};
export function usePassport(c: Client, r: Ticket) {
  const [value, set] = useState<{ id: string; rows: PassportEntry[] }>();
  const id = r.ref + "/" + r.version + "/" + r.last_action;
  const rows = value?.id === id ? value.rows : undefined;
  return {
    rows,
    toggle: () =>
      rows
        ? set(undefined)
        : c.run(async () => {
            const rows = await c.request<PassportEntry[]>(
              "officer/" + r.ref + "/passport",
            );
            set({ id, rows });
          }),
  };
}

// Pairing secrets stay in memory, outside the offline chat vault.
export function useTelegram(c: Client) {
  const [status, setStatus] = useState<{ bot: string; connected: boolean }>();
  const [code, setCode] = useState("");
  const account = c.auth;
  useEffect(() => {
    let active = true;
    if (!account) {
      setStatus(undefined);
      setCode("");
    }
    if (account?.role === "citizen") {
      const refresh = () =>
        void c
          .request<{ bot: string; connected: boolean }>("telegram")
          .then((data) => {
            if (!active) return;
            setStatus(data);
            if (data.connected) setCode("");
          })
          .catch(() => {});
      refresh();
      const poll = code ? setInterval(refresh, 4000) : undefined;
      const expire = code ? setTimeout(() => setCode(""), 300000) : undefined;
      return () => {
        active = false;
        clearInterval(poll);
        clearTimeout(expire);
      };
    }
  }, [account, code]);
  function toggle() {
    return c.run(async () => {
      if (status?.connected || code) {
        await c.request("telegram/unlink", {});
        setStatus({ bot: status?.bot ?? "", connected: false });
        setCode("");
      } else {
        const result = await c.request<{ code: string }>("telegram/code", {});
        setCode(result.code);
      }
    });
  }
  return { bot: status?.bot, connected: status?.connected, code, toggle };
}
export {
  usePeerReference,
  useCivicBalance,
  useCommunity,
  type Repair,
} from "./community";

export function safeArticle(url: string | null) {
  try {
    if (!url || !/^https:\/\//i.test(url)) return;
    const parsed = new URL(url);
    if (!parsed.username && !parsed.password) return parsed;
  } catch {
    return;
  }
}
export function useNews(
  c: Client,
  zone: string | undefined,
  lang: string,
  category?: string,
) {
  const [items, set] = useState<NewsItem[]>([]),
    [filter, choose] = useState("all"),
    [revision, update] = useState(0),
    [loading, wait] = useState(true),
    [failed, fail] = useState(false),
    [offset, page] = useState(0),
    [more, setMore] = useState(false);
  function refresh() {
    page(0);
    update((n) => n + 1);
  }
  useEffect(() => {
    page(0);
    choose("all");
  }, [zone, category, lang]);
  useEffect(() => {
    let live = true;
    if (!offset) set([]);
    wait(true);
    fail(false);
    if (!zone || !c.online || c.isLocal) {
      wait(false);
      fail(true);
      return;
    }
    c.news(
      zone,
      lang,
      filter === "category" ? category : null,
      offset,
      filter === "local_news" || filter === "advisory" ? filter : undefined,
    )
      .then((res) => {
        if (!live) return;
        set((prev) => (offset ? [...prev, ...res.items] : res.items));
        setMore(res.items.length === 20);
      })
      .catch(() => {
        if (live) fail(true);
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [zone, lang, category, c.online, c.isLocal, revision, offset, filter]);
  return {
    items: items.filter(
      (i) =>
        filter === "all" ||
        filter === i.source_kind ||
        (filter === "category" && i.category === category),
    ),
    filter,
    choose: (f: string) => {
      page(0);
      choose(f);
    },
    refresh,
    loading,
    failed,
    more,
    next: () => page(offset + 20),
  };
}

export function useAdminWorkspace(c: Client) {
  const admin = c.auth?.role === "admin";
  const overview = useAdminOverview(c, admin);
  const [dept, department] = useState(""),
    [zone, area] = useState(""),
    [role, group] = useState("");
  const [notice, notify] = useState<{ ref: string; dept: string }>();
  const [teamOpen, open] = useState(false);
  const [expanded, expand] = useState(false);
  function enter(code: string, place = zone) {
    expand(false);
    department(code);
    area(place);
    group("");
    open(false);
    notify(undefined);
  }
  useEffect(() => {
    enter("", "");
  }, [c.auth?.account, c.catalog?.pack]);
  return {
    ...overview,
    dept,
    zone,
    role,
    teamOpen,
    expanded,
    toggleCards: () => expand(!expanded),
    notice,
    enter,
    scope: admin
      ? { department: dept || undefined, zone: zone || undefined }
      : undefined,
    selectRole: (key: string) => {
      group(key);
      open(true);
    },
    toggleTeam: () => {
      group("");
      open(!teamOpen);
    },
    sent: (ref: string, code: string) => {
      enter(code);
      notify({ ref, dept: code });
    },
  };
}
export type AdminWorkspace = ReturnType<typeof useAdminWorkspace>;
