import { useRef, useState } from "react";
import type { Client, Draft, Ticket } from "./index";
import type { Hot, Task } from "./labVisual.ts";
export {
  groupTasksByRef,
  hotspotHeat,
  layoutTaskDag,
  taskNodeTone,
  type HeatZone,
  type Hot,
  type Task,
  type TaskDagEdge,
  type TaskDagLayout,
  type TaskDagNode,
  type TaskTone,
} from "./labVisual.ts";
export type Locale = "en" | "hi" | "mr";
export type Question = {
  prompt: string;
  type: "boolean" | "enum" | "text" | "integer";
  constraint: string;
};
export type Answers = Record<string, string | number | boolean>;
export type Assistant = {
  role: "neighbor" | "family" | "anganwadi" | "volunteer";
  consent: boolean;
  alias?: string;
  phone?: string;
};
export const roles = ["neighbor", "family", "anganwadi", "volunteer"] as const;
export function words(lang: Locale) {
  return (en: string, mr: string, hi: string) =>
    lang === "mr" ? mr : lang === "hi" ? hi : en;
}
export function draftChecks(d: Partial<Draft>, lang: Locale) {
  const t = words(lang);
  const route =
    d.risk || d.policy_gate === "RESTRICTED"
      ? t("Restricted review", "गोपनीय तपासणी", "गोपनीय समीक्षा")
      : d.policy_gate === "MANUAL"
        ? t("Human review", "मानवी तपासणी", "मानवी समीक्षा")
        : d.policy_gate === "MOCK_ONLY"
          ? t("Verification required", "पडताळणी आवश्यक", "सत्यापन आवश्यक")
          : d.policy_gate === "ASSIGN"
            ? t("Department assignment", "विभागाकडे", "विभाग को सौंपें")
            : t("Pending checks", "तपासणी बाकी", "जाँच बाकी");
  return [
    t("PII masked", "वैयक्तिक माहिती लपवली", "निजी जानकारी छिपाई") +
      " · " +
      (d.entities?.length ?? 0),
    [t("Policy", "धोरण", "नीति"), d.policy_version, route]
      .filter(Boolean)
      .join(" · "),
  ];
}
export function inspectionHint(code: string, lang: Locale) {
  const t = words(lang);
  switch (code) {
    case "C001":
      return t(
        "Check for poor drainage or a failed road patch.",
        "पाण्याचा निचरा व रस्ता दुरुस्ती तपासा.",
        "जल निकासी और सड़क की मरम्मत जाँचें।",
      );
    case "C003":
    case "C004":
      return t(
        "Check pressure changes, valve faults and pipe joints.",
        "दाब, झडपा व पाइपचे सांधे तपासा.",
        "दबाव, वाल्व और पाइप के जोड़ जाँचें।",
      );
    case "C008":
      return t(
        "Check for silt buildup and blocked outlets.",
        "गाळ व बंद नाले तपासा.",
        "गाद और बंद निकास जाँचें।",
      );
    case "C009":
      return t(
        "Check the feeder and recurring lamp failures.",
        "वीजपुरवठा व दिवे तपासा.",
        "बिजली की आपूर्ति और लैंप जाँचें।",
      );
    default:
      return t(
        "Compare repair records and inspect the site before determining a cause.",
        "कारण ठरवण्यापूर्वी दुरुस्तीची नोंद व ठिकाण तपासा.",
        "कारण तय करने से पहले मरम्मत का रिकॉर्ड और स्थल जाँचें।",
      );
  }
}
export function labels(lang: Locale) {
  const t = words(lang);
  return {
    title: t("Policy & fieldwork", "धोरण व क्षेत्रकाम", "नीति और क्षेत्र कार्य"),
    assist: t(
      "Filing for someone else?",
      "दुसऱ्यासाठी तक्रार करत आहात?",
      "किसी और के लिए शिकायत कर रहे हैं?",
    ),
    consent: t(
      "They asked me to report this",
      "त्यांनी मला तक्रार करायला सांगितली",
      "उन्होंने मुझे शिकायत दर्ज करने को कहा",
    ),
    role: [
      t("Neighbor", "शेजारी", "पड़ोसी"),
      t("Family", "कुटुंब", "परिवार"),
      t("Anganwadi worker", "अंगणवाडी सेविका", "आंगनवाड़ी कार्यकर्ता"),
      t("Volunteer", "स्वयंसेवक", "स्वयंसेवक"),
    ],
    questions: t("Additional details", "अधिक माहिती", "अतिरिक्त जानकारी"),
    save: t("Save answers", "उत्तरे जतन करा", "उत्तर सहेजें"),
    preview: t("Preview", "पूर्वावलोकन", "पूर्वावलोकन"),
    activate: t("Activate", "लागू करा", "लागू करें"),
    tasks: t("Linked work", "जोडलेली कामे", "संबंधित कार्य"),
    hot: t("Recurring issues", "वारंवार येणाऱ्या समस्या", "बार-बार आने वाली समस्याएँ"),
    refresh: t("Refresh", "पुन्हा तपासा", "फिर जाँचें"),
    note: t("Work note", "कामाचा तपशील", "कार्य विवरण"),
    send: t("Submit for confirmation", "पुष्टीसाठी पाठवा", "पुष्टि के लिए भेजें"),
    review: t("Evidence review", "पुरावा तपासणी", "साक्ष्य समीक्षा"),
    approve: t("Approve", "मंजूर करा", "मंज़ूर करें"),
    retry: t("Request another photo", "दुसरा फोटो मागवा", "दूसरी तस्वीर माँगें"),
    flag: t("Flag for audit", "लेखापरीक्षणासाठी पाठवा", "ऑडिट के लिए भेजें"),
    inspect: t("Schedule inspection", "तपासणी ठरवा", "निरीक्षण तय करें"),
    error: t(
      "Could not complete. Refresh and retry.",
      "पुन्हा तपासून प्रयत्न करा.",
      "फिर जाँचकर प्रयास करें।",
    ),
    yes: t("Yes", "होय", "हाँ"),
    no: t("No", "नाही", "नहीं"),
  };
}
export function promptFor(lang: Locale, k: string, q: Question) {
  const t = words(lang);
  const names: Record<string, string> = {
    landmark: t(q.prompt, "जवळची खूण", "पास का प्रमुख स्थान"),
    affected_sites: t(q.prompt, "बाधित ठिकाणे", "प्रभावित स्थल"),
    recurring: t(q.prompt, "यापूर्वी घडले का?", "पहले हुआ है?"),
    impact: t(q.prompt, "प्रभाव किती आहे?", "कितना असर है?"),
    time_band: t(q.prompt, "घटनेची वेळ", "घटना का समय"),
    access_blocked: t(q.prompt, "मार्ग बंद आहे का?", "रास्ता बंद है?"),
    days_seen: t(q.prompt, "किती दिवसांपासून?", "कितने दिन से?"),
    channel: t(q.prompt, "उत्तर कसे हवे?", "जवाब कैसे चाहिए?"),
  };
  return (
    (names[k] || q.prompt) + (q.type === "integer" ? " · " + q.constraint : "")
  );
}
export function questions(c: Client, d: Partial<Draft>) {
  return (
    c.catalog?.items.find((x) => x.code === d.category && x.zone === d.zone)
      ?.questions ?? {}
  );
}
export type PolicySnapshot = {
  version: string;
  title: string;
  source: string;
  departments: number;
  categories: number;
  local_rules: number;
  fields: number;
  all_fields: {
    id: string;
    prompt: string;
    type: string;
    constraint: string;
  }[];
  protected_categories: number;
  examples: {
    code: string;
    label: string;
    category: string;
    zone: string;
    department: string;
    department_name: string;
    sla_days: number;
    required_fields: string[];
    evidence_mode: string;
    escalation_hours: number[];
    sensitive: boolean;
    identity_hiding: boolean;
    review: boolean;
  }[];
};
export type Snapshot = {
  pack: string;
  version: string;
  enabled: boolean;
  snapshots?: PolicySnapshot[];
  log: {
    version: string;
    status: string;
    at: string;
    error?: string;
    affected?: number;
  }[];
};
type Diff = {
  status: string;
  error?: string;
  affected?: number;
  changes?: {
    ref: string;
    before: string;
    after: string;
    days: number;
    previous_days: number;
    due: string;
    evidence_mode: string;
    escalation_hours: number[];
    missing: string[];
    review: boolean;
  }[];
};
export function useLab(c: Client, lang: Locale) {
  const [policy, set] = useState<Snapshot>(),
    [tasks, work] = useState<Task[]>([]),
    [spots, hot] = useState<Hot[]>([]),
    [diff, show] = useState<Diff>(),
    [target, pick] = useState("V1"),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const t = words(lang),
    [sample, setSample] = useState(""),
    [probe, result] = useState("");
  const touched = useRef(false);
  const running = useRef(false);
  function screen(text: string, command = "") {
    result("");
    return c.run(async () => {
      const p = await c.request<{
        issue: string;
        blocked: boolean;
        entities?: string[];
        risky?: boolean;
      }>("packs/check-input", { text });
      result(
        [
          p.issue,
          p.blocked
            ? t("Blocked", "रोखले", "रोका गया")
            : t("No instruction detected", "सूचना आढळली नाही", "निर्देश नहीं मिला"),
          command,
          p.entities && "PII · " + p.entities.length,
          p.risky && t("Sensitive text", "संवेदनशील मजकूर", "संवेदनशील पाठ"),
        ]
          .filter(Boolean)
          .join(" · "),
      );
      setSample("");
    });
  }

  const role = c.auth?.role,
    k = labels(lang);
  async function read() {
    if (role === "admin") {
      const next = await c.request<Snapshot>("packs");
      set(next);
      if (!touched.current) pick(next.version);
    }
    if (role !== "district") work(await c.request<Task[]>("work"));
    if (role !== "reviewer") hot(await c.request<Hot[]>("hotspots"));
  }
  async function run(fn: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    wait(true);
    fail("");
    try {
      await fn();
    } catch {
      fail(k.error);
    } finally {
      running.current = false;
      wait(false);
    }
  }
  function change(apply: boolean, invalid?: string) {
    return run(async () => {
      const result = await c.request<Diff>(
        "packs/" + (apply ? "activate" : "preview"),
        {
          version: invalid ? "V3" : target,
          expected_pack: policy?.pack,
          invalid,
        },
      );
      show(result);
      if (apply && invalid) {
        // A rejected sample only updates the policy log.
        set(await c.request<Snapshot>("packs"));
      } else if (apply) {
        await read();
        await c.refresh();
      }
    });
  }
  return {
    sample,
    setSample,
    probe,
    result,
    screen,
    policy,
    tasks,
    spots,
    diff,
    target,
    select: (v: string) => {
      if (busy) return;
      touched.current = true;
      pick(v);
      show(undefined);
    },
    change,
    error,
    busy,
    load: () =>
      run(async () => {
        show(undefined);
        await read();
      }),
    act: (path: string, body: object) =>
      run(async () => {
        await c.request(path, body);
        await read();
        await c.refresh();
      }),
  };
}
export function labCase(c: Client, r: Ticket) {
  return {
    answer: (answers: Answers) =>
      c.run(async () => {
        await c.request(
          "grievances/" + r.ref + "/answers",
          { answers, version: r.version },
          "PUT",
        );
        await c.refresh();
      }),
    decide: (action: string) =>
      c.run(async () => {
        await c.request("officer/" + r.ref + "/verify", {
          action,
          version: r.version,
        });
        await c.refresh();
      }),
  };
}
import { nandedTalukas } from "../design/nandedMap.ts";
export function hotspotPins(spots: Hot[]) {
  return nandedTalukas.flatMap((p) => {
    const local = spots.filter((g) => g.zone === p.zone);
    if (!local.length) return [];
    const chronic = local.some((g) => g.recurring);
    return [
      {
        id: p.zone,
        label: p.zone + " · " + local.length,
        lat: p.lat,
        lon: p.lon,
        color: chronic ? "#963900" : "#135b90",
        symbol: chronic ? "!" : String(local.length),
        approximate: true,
      },
    ];
  });
}
