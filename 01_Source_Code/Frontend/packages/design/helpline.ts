import type { Locale, Taluka } from "./index";

export type CallStep =
  | "language"
  | "who"
  | "role"
  | "name"
  | "problem"
  | "zone"
  | "locality"
  | "affected"
  | "urgent"
  | "summary";
type Role = "volunteer" | "anganwadi" | "neighbour";
export type CallState = {
  step: CallStep;
  lang: Locale;
  role?: Role;
  name?: string;
  problem: string;
  zone: string;
  locality: string;
  affected: number;
  urgency: "normal" | "high";
};
export const DTMF_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "*",
  "0",
  "#",
] as const;

export const DTMF_FREQS: Record<string, [number, number]> = {
  "1": [697, 1209],
  "2": [697, 1336],
  "3": [697, 1477],
  "4": [770, 1209],
  "5": [770, 1336],
  "6": [770, 1477],
  "7": [852, 1209],
  "8": [852, 1336],
  "9": [852, 1477],
  "*": [941, 1209],
  "0": [941, 1336],
  "#": [941, 1477],
};

export function initialCall(lang: Locale): CallState {
  return {
    lang,
    step: "language",
    problem: "",
    zone: "",
    locality: "",
    affected: 0,
    urgency: "normal",
  };
}
const roles: Role[] = ["volunteer", "anganwadi", "neighbour"];
const prompts = {
  en: {
    who: ["Who is this for?", "Myself", "Someone else"],
    role: [
      "How are you helping?",
      "Volunteer",
      "Anganwadi worker",
      "Neighbour",
    ],
    name: ["What is their first name only?", "Asha", "Ravi"],
    problem: [
      "What is the problem?",
      "No water supply",
      "Streetlight not working",
      "Pothole in the road",
    ],
    zone: ["Which taluka?", "Nanded", "Bhokar", "Kinwat"],
    locality: ["Which village or area?", "Market square", "Station road"],
    affected: ["How many people are affected?", "1", "5", "20"],
    urgent: ["Is it urgent?", "Yes", "No"],
    summary: ["Is this correct? Yes opens a draft for review.", "Yes", "No"],
  },
  mr: {
    who: ["तक्रार कोणासाठी आहे?", "स्वतःसाठी", "दुसऱ्या व्यक्तीसाठी"],
    role: ["तुमची भूमिका काय आहे?", "स्वयंसेवक", "अंगणवाडी सेविका", "शेजारी"],
    name: ["त्यांचे फक्त पहिले नाव सांगा.", "आशा", "रवी"],
    problem: [
      "समस्या काय आहे?",
      "पाणी येत नाही",
      "रस्त्यावरचा दिवा बंद आहे",
      "रस्त्यावर खड्डा आहे",
    ],
    zone: ["कोणता तालुका?", "नांदेड", "भोकर", "किनवट"],
    locality: ["गाव किंवा परिसर कोणता?", "बाजार चौक", "स्टेशन रोड"],
    affected: ["किती लोकांना त्रास होत आहे?", "१", "५", "२०"],
    urgent: ["हे तातडीचे आहे का?", "होय", "नाही"],
    summary: [
      "ही माहिती बरोबर आहे का? होय म्हटल्यावर मसुदा तपासता येईल.",
      "होय",
      "नाही",
    ],
  },
  hi: {
    who: ["शिकायत किसके लिए है?", "अपने लिए", "किसी और के लिए"],
    role: [
      "आप किस भूमिका में मदद कर रहे हैं?",
      "स्वयंसेवक",
      "आंगनवाड़ी कार्यकर्ता",
      "पड़ोसी",
    ],
    name: ["उनका केवल पहला नाम बताएं।", "आशा", "रवि"],
    problem: [
      "समस्या क्या है?",
      "पानी नहीं आ रहा है",
      "सड़क की बत्ती बंद है",
      "सड़क में गड्ढा है",
    ],
    zone: ["कौन सी तहसील?", "नांदेड", "भोकर", "किनवट"],
    locality: ["गाँव या इलाका कौन सा है?", "बाज़ार चौक", "स्टेशन रोड"],
    affected: ["कितने लोग प्रभावित हैं?", "१", "५", "२०"],
    urgent: ["क्या यह अत्यावश्यक है?", "हाँ", "नहीं"],
    summary: ["क्या यह सही है? हाँ कहने पर मसौदा देख सकेंगे।", "हाँ", "नहीं"],
  },
};
const language = [
  "Press 1 for English, 2 for मराठी, 3 for हिंदी.",
  "English",
  "मराठी",
  "हिंदी",
];
export function question(s: CallState) {
  const [text, ...chips] =
    s.step === "language" ? language : prompts[s.lang][s.step];
  return {
    text,
    chips,
    choice: ["language", "who", "role", "urgent", "summary"].includes(s.step),
  };
}
export function keypadMode(
  s: CallState,
): "choice" | "example" | "number" | "text" {
  if (["language", "who", "role", "urgent", "summary"].includes(s.step))
    return "choice";
  if (["problem", "zone", "locality"].includes(s.step)) return "example";
  if (s.step === "affected") return "number";
  return "text";
}
export function keyLabels(s: CallState): Record<string, string> {
  const mode = keypadMode(s);
  if (mode !== "choice" && mode !== "example") return {};
  const { chips } = question(s);
  const out: Record<string, string> = {};
  chips.slice(0, 3).forEach((label, idx) => {
    out[String(idx + 1)] = label;
  });
  return out;
}
export function keypadHint(s: CallState): string {
  const mode = keypadMode(s);
  const count = question(s).chips.length;
  if (mode === "choice") {
    if (s.lang === "mr")
      return count === 3 ? "१, २ किंवा ३ दाबा" : "१ किंवा २ दाबा";
    if (s.lang === "hi") return count === 3 ? "1, 2 या 3 दबाएँ" : "1 या 2 दबाएँ";
    return count === 3 ? "Dial 1, 2, or 3" : "Dial 1 or 2";
  }
  if (mode === "example") {
    if (s.lang === "mr")
      return count === 3
        ? "पर्यायासाठी १–३ दाबा, किंवा बोला / लिहा"
        : "पर्यायासाठी १–२ दाबा, किंवा बोला / लिहा";
    if (s.lang === "hi")
      return count === 3
        ? "विकल्प के लिए 1–3 दबाएँ, या बोलें / लिखें"
        : "विकल्प के लिए 1–2 दबाएँ, या बोलें / लिखें";
    return count === 3
      ? "Dial 1–3 for a quick option, or speak / type"
      : "Dial 1–2 for a quick option, or speak / type";
  }
  if (mode === "number") {
    if (s.lang === "mr") return "संख्या दाबा आणि # (पुढे) दाबा (* पुसण्यासाठी)";
    if (s.lang === "hi") return "संख्या दबाएँ और # (आगे) दबाएँ (* मिटाने के लिए)";
    return "Dial the count, then # for Next (* backspace)";
  }
  if (s.lang === "mr") return "फक्त पहिले नाव बोला किंवा लिहा";
  if (s.lang === "hi") return "केवल पहला नाम बोलें या लिखें";
  return "Speak or type the first name only";
}
const PRESS_WORDS: Record<Locale, [string, string, string]> = {
  en: ["Press", "for", "or speak or type your answer."],
  mr: ["दाबा", "साठी", "किंवा तुमचे उत्तर बोला किंवा लिहा."],
  hi: ["दबाएँ", "के लिए", "या अपना जवाब बोलें या लिखें।"],
};
const NUMBER_SPOKEN: Record<Locale, string> = {
  en: "Dial the number on the keypad and press hash, or speak or type it.",
  mr: "कीपॅडवर संख्या दाबा आणि हॅश दाबा, किंवा बोला किंवा लिहा.",
  hi: "कीपैड पर संख्या दबाएँ और हैश दबाएँ, या बोलें या लिखें।",
};
const DEV_NUM = ["१", "२", "३"];
export function helplineBadge(lang: Locale): string {
  return lang === "en" ? "Helpline" : "हेल्पलाइन";
}
export function summaryActionLabels(lang: Locale): Record<string, string> {
  if (lang === "mr")
    return { 1: "आत्ता पाठवा", 2: "मसुदा तपासा", 3: "समस्या बदला" };
  if (lang === "hi") return { 1: "अभी जमा करें", 2: "मसौदा जाँचें", 3: "समस्या बदलें" };
  return { 1: "Submit now", 2: "Review draft", 3: "Edit problem" };
}
export function summarySpokenPrompt(s: CallState, summaryText: string): string {
  const head = summaryText ? summaryText + ". " : "";
  if (s.lang === "mr")
    return `${head}ही माहिती बरोबर आहे का? आत्ता पाठवण्यासाठी १ दाबा, मसुदा तपासण्यासाठी २ दाबा, समस्या बदलण्यासाठी ३ दाबा.`;
  if (s.lang === "hi")
    return `${head}क्या यह सही है? अभी जमा करने के लिए 1 दबाएँ, मसौदा जाँचने के लिए 2 दबाएँ, समस्या बदलने के लिए 3 दबाएँ।`;
  return `${head}Is this correct? Press 1 to submit now, Press 2 to review the draft, Press 3 to edit the problem.`;
}
export function submittedSpokenPrompt(
  lang: Locale,
  ref: string,
  stateText: string,
): string {
  const spaced = ref.replace(/^CR-/, "C R ");
  if (lang === "mr")
    return `तक्रार ${spaced} नोंदवली गेली. स्थिती: ${stateText}. इतिहास पाहण्यासाठी १ दाबा, किंवा नवीन कॉलसाठी २ दाबा.`;
  if (lang === "hi")
    return `शिकायत ${spaced} दर्ज हो गई। स्थिति: ${stateText}। इतिहास देखने के लिए 1 दबाएँ, या नई कॉल के लिए 2 दबाएँ।`;
  return `Complaint ${spaced} submitted. Status: ${stateText}. Press 1 to track in history, or Press 2 for a new call.`;
}
export function trackSpokenPrompt(
  lang: Locale,
  items: { ref: string; stateText: string; zoneText: string }[],
): string {
  if (!items.length) {
    if (lang === "mr")
      return "अद्याप कोणतीही नोंदवलेली तक्रार नाही. परत जाण्यासाठी १ दाबा.";
    if (lang === "hi")
      return "अभी कोई दर्ज शिकायत नहीं है। वापस जाने के लिए 1 दबाएँ।";
    return "You have no submitted complaints yet. Press 1 to go back.";
  }
  const parts = items.slice(0, 3).map((item, idx) => {
    const key = lang === "mr" ? DEV_NUM[idx] : String(idx + 1);
    const short = item.ref.slice(-4);
    if (lang === "mr")
      return `${short} ${item.zoneText} ${item.stateText} साठी ${key} दाबा`;
    if (lang === "hi")
      return `${short} ${item.zoneText} ${item.stateText} के लिए ${key} दबाएँ`;
    return `Press ${key} for ${short}, ${item.stateText} in ${item.zoneText}`;
  });
  return parts.join(", ") + ".";
}
export function spokenPrompt(s: CallState, summaryText = ""): string {
  const { text, chips } = question(s);
  if (s.step === "language") return text;
  const mode = keypadMode(s);
  const head = summaryText ? summaryText + ". " + text : text;
  if (mode === "number") return `${head} ${NUMBER_SPOKEN[s.lang]}`;
  if (mode !== "choice" && mode !== "example") return head;
  const [press, forWord, alt] = PRESS_WORDS[s.lang];
  const parts = chips.slice(0, 3).map((label, idx) => {
    const key = s.lang === "mr" ? DEV_NUM[idx] : String(idx + 1);
    return s.lang === "en"
      ? `${press} ${key} ${forWord} ${label}`
      : `${label} ${forWord} ${key} ${press}`;
  });
  const suffix = mode === "example" ? ` ${alt}` : ".";
  return `${head} ${parts.join(", ")}${suffix}`;
}
export function readback(s: CallState, zone: string) {
  const role = s.role ? prompts[s.lang].role[roles.indexOf(s.role) + 1] : "";
  const person = s.name ? s.name + " · " + role : prompts[s.lang].who[1];
  const urgent = s.urgency === "high";
  return [
    person,
    s.problem,
    s.locality + ", " + zone,
    s.lang === "mr"
      ? s.affected + " लोक. " + (urgent ? "तातडीचे" : "सामान्य")
      : s.lang === "hi"
        ? s.affected + " लोग। " + (urgent ? "अत्यावश्यक" : "सामान्य")
        : s.affected + " people. " + (urgent ? "Urgent" : "Normal priority"),
  ].join(". ");
}
function normalize(text: string) {
  return text
    .normalize("NFC")
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
    .toLowerCase()
    .replace(/[.,!?।]+$/u, "")
    .trim();
}
const counts: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ten: 10,
  twenty: 20,
  एक: 1,
  दोन: 2,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाच: 5,
  पाँच: 5,
  पांच: 5,
  दहा: 10,
  दस: 10,
  वीस: 20,
  बीस: 20,
};
export function answer(
  s: CallState,
  input: string,
  towns: readonly Pick<Taluka, "zone" | "names">[],
): CallState | "review" | undefined {
  const value = input
    .trim()
    .replace(/[.।]+$/u, "")
    .trim();
  const v = normalize(value);
  if (!v) return;
  const { chips } = question(s);
  let n = /^[123]$/.test(v)
    ? Number(v)
    : chips.findIndex((c) => normalize(c) === v) + 1;
  if (!n && s.step === "language")
    n =
      (
        { marathi: 2, hindi: 3, हिन्दी: 3, इंग्रजी: 1, इंग्लिश: 1 } as Record<
          string,
          number
        >
      )[v] ?? 0;
  if (!n && (s.step === "urgent" || s.step === "summary"))
    n = /^(yes|हो|होय|हां|हाँ|बरोबर|सही|हो बरोबर आहे)$/.test(v)
      ? 1
      : /^(no|नाही|नहीं|नही|नको)$/.test(v)
        ? 2
        : 0;
  switch (s.step) {
    case "language":
      return n
        ? { ...s, step: "who", lang: (["en", "mr", "hi"] as const)[n - 1] }
        : undefined;
    case "who":
      return n === 1 || n === 2
        ? { ...s, step: n === 1 ? "problem" : "role" }
        : undefined;
    case "role":
      return n ? { ...s, step: "name", role: roles[n - 1] } : undefined;
    case "name":
      return /^\p{L}[\p{L}\p{M}]{0,39}$/u.test(value)
        ? { ...s, step: "problem", name: value }
        : undefined;
    case "problem":
      return value.length >= 2 && value.length <= 1500
        ? { ...s, step: "zone", problem: value }
        : undefined;
    case "zone": {
      const matches = towns.filter((t) =>
        [t.zone, ...Object.values(t.names)].some((alias) =>
          v.split(/[\s,]+/).includes(normalize(alias)),
        ),
      );
      return matches.length === 1
        ? { ...s, step: "locality", zone: matches[0].zone }
        : undefined;
    }
    case "locality":
      return value.length >= 2 && value.length <= 120
        ? { ...s, step: "affected", locality: value }
        : undefined;
    case "affected": {
      const digits = v.match(/\d+/g);
      const count =
        digits?.length === 1 && !/[.+-]/.test(v)
          ? Number(digits[0])
          : counts[v.split(" ")[0]];
      return count > 0 && count <= 1000000
        ? { ...s, step: "urgent", affected: count }
        : undefined;
    }
    case "urgent":
      return n === 1 || n === 2
        ? { ...s, step: "summary", urgency: n === 1 ? "high" : "normal" }
        : undefined;
    case "summary":
      return n === 1
        ? "review"
        : n === 2
          ? { ...s, step: "problem" }
          : undefined;
  }
}
