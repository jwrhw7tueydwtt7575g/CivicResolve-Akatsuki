import { useEffect, useState } from "react";
import type { Client } from "./index";
import { words, type Locale } from "./lab.ts";
export function reportLabels(lang: Locale) {
  const t = words(lang);
  return {
    scope: t("Report scope", "अहवालाची व्याप्ती", "रिपोर्ट का दायरा"),
    recurring: t(
      "Recurring only",
      "फक्त वारंवार होणाऱ्या समस्या",
      "केवल बार-बार होने वाली समस्याएँ",
    ),
    all: t("All area issues", "परिसरातील सर्व समस्या", "क्षेत्र की सभी समस्याएँ"),
    area: t("Report area", "अहवालाचा परिसर", "रिपोर्ट क्षेत्र"),
    choose: t("Choose an area", "परिसर निवडा", "क्षेत्र चुनें"),
    historyError: t(
      "Report history unavailable",
      "अहवाल इतिहास उपलब्ध नाही",
      "रिपोर्ट इतिहास उपलब्ध नहीं",
    ),
    recent: t("Recent reports", "अलीकडील अहवाल", "हाल की रिपोर्ट"),
    cases: t("cases", "प्रकरणे", "मामले"),
    simulated: t("Simulated dates", "काल्पनिक तारखा", "काल्पनिक तिथियाँ"),
    source: {
      manual: t("Edited", "संपादित", "संपादित"),
      rules: t("Template", "नमुना", "प्रारूप"),
      deepseek: "DeepSeek",
    },
    error: t(
      "Could not confirm dispatch. Retry the same report, or preview again if the area changed.",
      "पाठवल्याची पुष्टी नाही. पुन्हा प्रयत्न करा किंवा परिसर बदलल्यास नवीन पूर्वावलोकन पहा.",
      "भेजने की पुष्टि नहीं हुई। फिर कोशिश करें या क्षेत्र बदलने पर नया पूर्वावलोकन देखें।",
    ),
    invalid: t(
      "Preview unavailable. Check the area and remove personal details.",
      "पूर्वावलोकन उपलब्ध नाही. परिसर तपासा आणि वैयक्तिक माहिती काढा.",
      "पूर्वावलोकन उपलब्ध नहीं। क्षेत्र जाँचें और निजी जानकारी हटाएँ।",
    ),
    preview: t(
      "Preview area report",
      "परिसराचा अहवाल पहा",
      "क्षेत्रीय रिपोर्ट का पूर्वावलोकन",
    ),
    busy: t("Working…", "प्रक्रिया सुरू…", "प्रक्रिया जारी…"),
    avg: t(
      "recurring · Avg impact",
      "वारंवार · सरासरी परिणाम",
      "दोहराए गए · औसत प्रभाव",
    ),
    private: t(
      "No personal details",
      "वैयक्तिक माहिती नको",
      "निजी जानकारी न डालें",
    ),
    summary: t("Area summary", "परिसराचा सारांश", "क्षेत्र का सारांश"),
    sent: t("In-app sent", "अ‍ॅपमध्ये पाठवले", "ऐप में भेजा"),
    none: t("No matching staff", "संबंधित कर्मचारी नाहीत", "संबंधित कर्मचारी नहीं"),
    empty: t(
      "No matching public cases. Try all area issues or another area.",
      "सार्वजनिक प्रकरणे नाहीत. सर्व समस्या किंवा दुसरा परिसर निवडा.",
      "सार्वजनिक मामले नहीं मिले। सभी समस्याएँ या दूसरा क्षेत्र चुनें।",
    ),
    edit: t("Preview edited summary", "संपादित सारांश पहा", "संपादित सारांश देखें"),
    send: (n: number) =>
      t(
        "Send same report to all " + n + " departments",
        "सर्व " + n + " विभागांना हा अहवाल पाठवा",
        "सभी " + n + " विभागों को यही रिपोर्ट भेजें",
      ),
    note: t(
      "Aggregate planning aid. Possible causes need field verification.",
      "नियोजनासाठी एकत्रित माहिती. संभाव्य कारणे प्रत्यक्ष तपासा.",
      "योजना हेतु समेकित जानकारी। संभावित कारण स्थल पर जाँचें।",
    ),
    received: t(
      "Area report received",
      "परिसराचा अहवाल मिळाला",
      "क्षेत्रीय रिपोर्ट मिली",
    ),
  };
}
export type Report = {
  report_id?: string;
  zone: string;
  summary: string;
  source: "deepseek" | "rules" | "manual";
  disclaimer: string;
  simulated: boolean;
  departments: string[];
  total_cases: number;
  recurring_count: number;
  avg_impact_score: number | null;
  report_hash: string;
  provenance?: string | null;
  date_range: string[];
  root_cause_hints: string[];
  dispatch?: {
    dept: string;
    in_app_sent: boolean;
    recipient_count: number;
    external_alert_queued: boolean;
  }[];
  created?: string;
  already_sent?: boolean;
};

export function useReports(c: Client, zone: string) {
  const [all, setAll] = useState(false);
  const [history, save] = useState<Report[]>([]);
  const [historyError, failed] = useState(false);
  const assigned = ["officer", "supervisor"].includes(c.auth?.role ?? "")
    ? c.auth?.zone
    : null;
  const areas = assigned
    ? [assigned]
    : Array.from(new Set(c.catalog?.items.map((x) => x.zone))).sort();
  const area = assigned || zone;
  const latest = c.events
    .filter((e) => e.kind === "hotspot.report")
    .at(-1)?.seq;
  const recent = history.filter((r) => !area || r.zone === area).slice(0, 5);
  useEffect(() => {
    let live = true;
    c.request<Report[]>("hotspots/reports")
      .then((items) => {
        if (live) {
          save(items);
          failed(false);
        }
      })
      .catch(() => {
        if (live) failed(true);
      });
    return () => {
      live = false;
    };
  }, [c.auth?.account, c.catalog?.pack, latest]);
  function sent(item: Report) {
    save((prev) => [
      item,
      ...prev.filter((r) => r.report_id !== item.report_id),
    ]);
  }
  return { area, areas, assigned, all, setAll, recent, historyError, sent };
}
export type FormProps = {
  c: Client;
  area: string;
  all: boolean;
  lang: Locale;
  sent: (r: Report) => void;
};
export function useReportForm(
  { c, area, all, sent, lang }: FormProps,
  uuid: () => string,
) {
  const k = reportLabels(lang);
  const [report, set] = useState<Report>();
  const [summary, edit] = useState("");
  const [operation, op] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const changed = !!report && summary !== report.summary;
  async function run(send = false, edited = false) {
    if (!area) {
      fail(k.choose);
      return;
    }
    wait(true);
    fail("");
    try {
      const item = await c.request<Report>(
        "hotspots/report/" + (send ? "send" : "preview"),
        {
          zone: area,
          include_non_recurring: all,
          ...(send || edited ? { summary } : {}),
          ...(send
            ? {
                operation,
                preview_hash: report?.report_hash,
                provenance: report?.provenance,
              }
            : {}),
        },
      );
      if (send) sent(item);
      else op(uuid());
      set(item);
      edit(item.summary);
    } catch {
      fail(send ? k.error : k.invalid);
    } finally {
      wait(false);
    }
  }
  return { k, report, summary, edit, busy, error, changed, run };
}
