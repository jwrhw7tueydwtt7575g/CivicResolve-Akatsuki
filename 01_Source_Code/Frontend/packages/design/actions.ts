import type { Client } from "../contracts";
import { labels, type Locale } from "./index";
import { talukaName } from "./nandedMap";

const messages = {
  en: {
    policy: "Policy",
    services: "Service timelines",
    areas: "areas",
    types: "categories",
    news: "active updates",
    reportTitle: "Report a problem",
    reportDetail: "Describe the issue, upload a photo, or drop a pin",
    reportPrompt: "I want to report a problem",
    newsTitle: "Local news & updates",
    newsPrompt: (zone?: string) => (zone ? `${zone} news` : "Local news"),
    newsFallback: "Verified advisories and civic bulletins",
    issuesTitle: "Issues by people",
    issuesDetail: "See aggregated public complaints (k>=3)",
    issuesPrompt: "Issues reported by people",
  },
  hi: {
    policy: "नीति",
    services: "सेवा समयसीमा",
    areas: "क्षेत्र",
    types: "श्रेणियाँ",
    news: "सक्रिय अपडेट",
    reportTitle: "शिकायत दर्ज करें",
    reportDetail: "समस्या बताएँ, फ़ोटो अपलोड करें, या पिन लगाएँ",
    reportPrompt: "मुझे शिकायत दर्ज करनी है",
    newsTitle: "स्थानीय समाचार व अपडेट",
    newsPrompt: (zone?: string) => (zone ? `${zone} समाचार` : "स्थानीय समाचार"),
    newsFallback: "सत्यापित सूचनाएँ और नागरिक बुलेटिन",
    issuesTitle: "लोगों की शिकायतें",
    issuesDetail: "सार्वजनिक शिकायत समूह देखें (न्यूनतम 3)",
    issuesPrompt: "लोगों की शिकायतें दिखाएँ",
  },
  mr: {
    policy: "धोरण",
    services: "सेवेची कालमर्यादा",
    areas: "परिसर",
    types: "प्रकार",
    news: "सक्रिय बातम्या",
    reportTitle: "तक्रार नोंदवा",
    reportDetail: "समस्या सांगा, फोटो अपलोड करा, किंवा पिन ठेवा",
    reportPrompt: "मला तक्रार नोंदवायची आहे",
    newsTitle: "स्थानिक बातम्या व अद्यतने",
    newsPrompt: (zone?: string) => (zone ? `${zone} बातम्या` : "स्थानिक बातम्या"),
    newsFallback: "पडताळलेल्या सूचना व नागरी बातम्या",
    issuesTitle: "लोकांच्या समस्या",
    issuesDetail: "सार्वजनिक तक्रार समूह पहा (किमान ३)",
    issuesPrompt: "लोकांच्या तक्रारी दाखवा",
  },
};
type Action = {
  kind: "report" | "news" | "issues" | "map" | "case" | "policy";
  title: string;
  detail: string;
  run: () => void;
};
export function homeActions(
  c: Client,
  lang: Locale,
  openMap: (zone: string) => void,
  _select: (id: string) => void,
) {
  const t = labels[lang],
    copy = messages[lang];
  const items = c.catalog?.items ?? [];
  const areas = new Set(items.map((i) => i.zone));
  const summaries = c.regions.filter((r) => areas.has(r.zone));
  const active = summaries
    .filter((r) => r.active_advisories > 0)
    .sort(
      (a, b) =>
        b.overdue_advisories - a.overdue_advisories ||
        b.active_advisories - a.active_advisories ||
        (b.last_updated ?? "").localeCompare(a.last_updated ?? "") ||
        a.zone.localeCompare(b.zone),
    );
  const focus = active[0];
  const actions: Action[] = [
    {
      kind: "report",
      title: copy.reportTitle,
      detail: copy.reportDetail,
      run: () => {
        if (!c.text.trim()) void c.sendText(copy.reportPrompt);
      },
    },
    {
      kind: "news",
      title: copy.newsTitle,
      detail: focus
        ? focus.headline?.[lang] || talukaName(focus.zone, lang)
        : copy.newsFallback,
      run: () => {
        if (!c.online || c.text.trim()) openMap(focus?.zone ?? "");
        else void c.sendText(copy.newsPrompt(focus?.zone));
      },
    },
    {
      kind: "issues",
      title: copy.issuesTitle,
      detail: copy.issuesDetail,
      run: () => {
        if (!c.online || c.text.trim()) openMap(focus?.zone ?? "");
        else void c.sendText(copy.issuesPrompt);
      },
    },
    {
      kind: "map",
      title: t[52],
      detail: summaries.length
        ? `${summaries.length} ${copy.areas} · ${active.reduce((n, row) => n + row.active_advisories, 0)} ${copy.news}`
        : t[35],
      run: () => openMap(""),
    },
  ];
  return actions;
}
