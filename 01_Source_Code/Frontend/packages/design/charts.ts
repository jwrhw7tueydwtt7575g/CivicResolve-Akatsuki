import type { Locale } from "./index";
import { categoryText } from "./categories.ts";

const words = {
  title: ["Reports by issue", "समस्येनुसार तक्रारी", "समस्या के अनुसार शिकायतें"],
  sample: [
    "Illustration only · sample counts",
    "फक्त उदाहरण · नमुना आकडे",
    "केवल उदाहरण · नमूना आँकड़े",
  ],
  live: [
    "Public groups of 3+ open reports",
    "३ किंवा अधिक खुल्या तक्रारींचे सार्वजनिक गट",
    "३ या अधिक खुली शिकायतों के सार्वजनिक समूह",
  ],
  total: ["Reports", "तक्रारी", "शिकायतें"],
  sampleTotal: ["Sample", "नमुना", "नमूना"],
  other: ["Other issues", "इतर समस्या", "अन्य समस्याएँ"],
  queue: ["Queue breakdown", "तक्रारींचे विभाजन", "शिकायतों का विवरण"],
  stages: ["Case progress", "तक्रारींची प्रगती", "शिकायतों की प्रगति"],
  open: ["Open", "खुल्या", "खुली"],
  waiting: ["Awaiting confirmation", "पुष्टी बाकी", "पुष्टि बाकी"],
  closed: ["Closed", "बंद", "बंद"],
  overdue: ["Overdue", "मुदत संपली", "समय सीमा पार"],
  empty: [
    "No eligible reports in this view",
    "या दृश्यात पात्र तक्रारी नाहीत",
    "इस दृश्य में कोई पात्र शिकायत नहीं है",
  ],
  scope: [
    "Filtered queue · groups of 3+ only",
    "निवडलेली यादी · फक्त ३ किंवा अधिक तक्रारींचे गट",
    "चुनी हुई सूची · केवल ३ या अधिक शिकायतों के समूह",
  ],
  reset: ["Show total", "एकूण दाखवा", "कुल दिखाएँ"],
  preview: ["View example", "उदाहरण पहा", "उदाहरण देखें"],
  hide: ["Hide example", "उदाहरण लपवा", "उदाहरण छिपाएँ"],
};
export function chartText(lang: Locale) {
  const index = lang === "en" ? 0 : lang === "mr" ? 1 : 2;
  return (key: keyof typeof words) => words[key][index];
}

// Fixed illustrative data is separate from public reports and queue metrics.
const examples: Record<string, number[]> = {
  Ardhapur: [9, 17, 6, 12],
  Bhokar: [13, 17, 9, 6],
  Biloli: [11, 6, 13, 8],
  Degloor: [10, 7, 15, 9],
  Dharmabad: [12, 7, 6, 16],
  Hadgaon: [18, 12, 9, 6],
  Himayatnagar: [8, 9, 15, 12],
  Kandhar: [14, 16, 7, 9],
  Kinwat: [9, 8, 16, 7],
  Loha: [13, 6, 9, 14],
  Mahur: [12, 15, 8, 6],
  Mudkhed: [15, 9, 12, 6],
  Mukhed: [16, 13, 6, 9],
  Naigaon: [7, 12, 10, 16],
  Nanded: [21, 18, 14, 9],
  Umri: [10, 16, 8, 11],
};
export type Group = { category: string; count: number; label?: string };
export function exampleGroups(zone: string): Group[] {
  if (!Object.hasOwn(examples, zone)) return [];
  return examples[zone].map((count, i) => ({
    category: ["C004", "C001", "C006", "C008"][i],
    count,
  }));
}
const palette = [
  "#087e76",
  "#d57624",
  "#5362bc",
  "#c14972",
  "#3584bd",
  "#897124",
  "#8a56b0",
  "#418741",
  "#ad4942",
  "#33727f",
];
export function issueColor(code: string) {
  const known: Record<string, string> = {
    C004: palette[0],
    water: palette[0],
    C001: palette[1],
    C006: palette[2],
    C008: palette[3],
    __other: "#718096",
  };
  if (Object.hasOwn(known, code)) return known[code];
  if (/^C\d{3}$/.test(code))
    return `hsl(${(Number(code.slice(1)) * 137.508 + 22) % 360}, 58%, 43%)`;
  const n = Array.from(code).reduce(
    (sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0,
    0,
  );
  return palette[4 + (n % 6)];
}

export function distribution(groups: Group[], lang: Locale) {
  const merged = new Map<string, Group>();
  for (const g of groups) {
    if (!Number.isSafeInteger(g.count) || g.count < 3) continue;
    const prev = merged.get(g.category);
    if (prev) prev.count += g.count;
    else merged.set(g.category, { ...g });
  }
  const rows = [...merged.values()].sort(
    (a, b) => b.count - a.count || a.category.localeCompare(b.category),
  );
  if (rows.length > 6) {
    const rest = rows.splice(5);
    rows.push({
      category: "__other",
      count: rest.reduce((n, r) => n + r.count, 0),
      label: chartText(lang)("other"),
    });
  }
  const total = rows.reduce((n, r) => n + r.count, 0);
  let start = 0;
  const slices = rows.map((r) => {
    const end = start + r.count;
    const angle = (v: number) => (2 * Math.PI * v) / total;
    const point = (v: number) =>
      [60 + 47 * Math.sin(angle(v)), 60 - 47 * Math.cos(angle(v))].join(" ");
    const path =
      r.count === total
        ? "M60 13 A47 47 0 1 1 60 107 A47 47 0 1 1 60 13"
        : `M${point(start)} A47 47 0 ${2 * r.count > total ? 1 : 0} 1 ${point(end)}`;
    start = end;
    return {
      ...r,
      label: categoryText(r.category, lang, r.label),
      color: issueColor(r.category),
      path,
      percent: Math.floor((100 * r.count) / total),
    };
  });
  const remaining = 100 - slices.reduce((sum, s) => sum + s.percent, 0);
  for (const row of [...slices]
    .sort((a, b) => ((100 * b.count) % total) - ((100 * a.count) % total))
    .slice(0, remaining))
    row.percent++;
  return { total, slices };
}

type QueueRow = {
  category: string;
  state: string;
  restricted?: boolean;
  hidden?: boolean;
  sla?: { step: string } | null;
};
export function queueStats(
  rows: QueueRow[],
  labels: Map<string, string>,
  lang: Locale,
) {
  const counts = new Map<string, number>();
  const stages = { open: 0, waiting: 0, closed: 0, overdue: 0 };
  for (const r of rows) {
    if (r.restricted || r.hidden) continue;
    counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
    if (r.state === "RESOLVED") stages.waiting++;
    else if (r.state === "CLOSED") stages.closed++;
    else if (r.sla && r.sla.step !== "pre_breach") stages.overdue++;
    else stages.open++;
  }
  const groups = Array.from(counts, ([category, count]) => ({
    category,
    count,
    label: labels.get(category),
  })).filter((g) => g.count >= 3);
  const copy = chartText(lang);
  const bars = (["open", "overdue", "waiting", "closed"] as const)
    .map((id, i) => ({
      id,
      label: copy(id),
      count: stages[id],
      color: ["#087e76", "#c24843", "#d57624", "#5362bc"][i],
    }))
    .filter((b) => b.count >= 3);
  return { groups, bars };
}

export function queueView(
  rows: QueueRow[],
  labels: Map<string, string>,
  lang: Locale,
  area: string | undefined | null,
  preview: boolean,
) {
  const live = queueStats(rows, labels, lang);
  const empty = !live.groups.length && !live.bars.length;
  const zone = area && exampleGroups(area).length ? area : "Hadgaon";
  if (!empty || !preview) return { ...live, empty, zone, sample: false };
  const groups = exampleGroups(zone);
  const total = groups.reduce((n, g) => n + g.count, 0);
  const t = chartText(lang);
  const bars = [
    { id: "open", label: t("open"), color: "#087e76", count: total - 18 },
    { id: "overdue", label: t("overdue"), color: "#c24843", count: 4 },
    { id: "waiting", label: t("waiting"), color: "#d57624", count: 6 },
    { id: "closed", label: t("closed"), color: "#5362bc", count: 8 },
  ];
  return { groups, bars, empty, zone, sample: true };
}
