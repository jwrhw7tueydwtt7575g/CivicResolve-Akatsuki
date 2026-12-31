import type { Locale } from "./index";

// Localized labels for the live autofill intake sidebar / mobile sheet,
// pin picker, related news strip, duplicate append flow and photo vision.
const words: Record<string, [string, string, string]> = {
  previousCase: ["Previous case", "मागील तक्रार", "पिछली शिकायत"],
  nextCase: ["Next case", "पुढील तक्रार", "अगली शिकायत"],
  incidents: ["incidents", "घटना", "घटनाएँ"],
  withdraw: ["Reopen case", "तक्रार पुन्हा उघडा", "शिकायत फिर खोलें"],
  withdrawHint: [
    "Withdraw the submitted proof and reopen this case?",
    "पुरावा मागे घेऊन तक्रार पुन्हा उघडायची?",
    "प्रमाण वापस लेकर शिकायत फिर खोलें?",
  ],
  correction: [
    "Suggest a training correction",
    "प्रशिक्षणासाठी दुरुस्ती सुचवा",
    "प्रशिक्षण हेतु सुधार सुझाएँ",
  ],
  correctionHint: [
    "Allow this redacted synthetic example in the supervisor review dataset?",
    "हा ओळख लपवलेला काल्पनिक नमुना पर्यवेक्षकांच्या पुनरावलोकनासाठी पाठवायचा?",
    "यह पहचान रहित काल्पनिक उदाहरण पर्यवेक्षक की समीक्षा के लिए भेजें?",
  ],
  evidencePhotos: [
    "View unverified photos",
    "अपडताळलेले फोटो पहा",
    "असत्यापित तस्वीरें देखें",
  ],
  hours: [
    "Hours to completion",
    "काम पूर्ण होण्यास लागणारे तास",
    "काम पूरा होने में घंटे",
  ],
  scheduled: ["Scheduled", "नियोजित", "निर्धारित"],
  cancelled: ["Cancelled", "रद्द", "रद्द"],
  hybrid: ["Hybrid", "मिश्र", "मिश्रित"],
  map: ["Map", "नकाशा", "नक्शा"],
  split: ["Split", "दोन्ही", "दोनों"],
  list: ["List", "यादी", "सूची"],
  queueTab: ["Queue", "रांग", "कतार"],
  historyTab: ["History", "इतिहास", "इतिहास"],
  kpiActive: ["Active", "सक्रिय", "सक्रिय"],
  kpiOverdue: ["Overdue", "मुदत संपली", "विलंबित"],
  kpiWorking: ["In progress", "काम सुरू", "कार्य जारी"],
  kpiWaiting: ["Awaiting confirm", "पुष्टी प्रतीक्षा", "पुष्टि प्रतीक्षा"],
  kpiHistory: ["Completed", "पूर्ण", "पूर्ण"],
  kpiPinned: ["Pinned", "पिन केलेले", "पिन किए गए"],
  slaHealth: ["SLA health", "मुदत स्थिती", "समयसीमा स्वास्थ्य"],
  onTrack: ["On track", "वेळेवर", "समय पर"],
  pinCoverage: ["Map pin coverage", "नकाशा पिन प्रमाण", "नक्शा पिन कवरेज"],
  historyEmpty: [
    "No resolved or closed cases yet.",
    "अद्याप सोडवलेल्या किंवा बंद तक्रारी नाहीत.",
    "अभी कोई हल या बंद शिकायत नहीं है।",
  ],
  historySub: [
    "Resolved, closed, and reopened cases with full decision passport and thread.",
    "निराकरण झालेल्या, बंद व पुन्हा उघडलेल्या तक्रारींचा संपूर्ण इतिहास व नोंदी.",
    "हल, बंद और फिर खोली गई शिकायतों का पूरा निर्णय पासपोर्ट व संवाद।",
  ],
  dueIn: ["Due in", "उर्वरित", "शेष"],
  lateBy: ["Overdue", "उशीर", "विलंब"],
  openCase: ["Open", "उघडा", "खोलें"],
  reopened: ["Reopened", "पुन्हा उघडले", "फिर खोली गई"],
  deptTools: ["Department tools", "विभागीय साधने", "विभागीय उपकरण"],
  pinned: ["Pinned", "पिन आहे", "पिन है"],
  unpinned: [
    "Unpinned (zone only)",
    "पिन नाही (फक्त परिसर)",
    "पिन नहीं (केवल क्षेत्र)",
  ],
  status: ["Status", "स्थिती", "स्थिति"],
  coordinates: ["Coordinates", "अक्षांश-रेखांश", "निर्देशांक"],
  copyValue: ["Copy", "कॉपी करा", "कॉपी करें"],
  insightsShort: ["Insights", "आढावा", "सार"],
  unpinnedShort: ["Unpinned", "पिन नाही", "बिना पिन"],
  legendHigh: ["Overdue / high", "उशीर / अत्यंत तातडीचे", "विलंबित / अत्यावश्यक"],
  legendNormal: ["Pending / normal", "प्रलंबित / सामान्य", "लंबित / सामान्य"],
  legendLow: ["Low / resolved", "कमी / सोडवले", "कम / हल हुआ"],
  insights: ["Queue insights", "तक्रारींचा आढावा", "शिकायतों का सार"],
  actions: ["Update & complete", "स्थिती बदला व पूर्ण करा", "स्थिति बदलें और पूरा करें"],
  evidence: ["Evidence & passport", "पुरावे व नोंदी", "सबूत और रिकॉर्ड"],
  gps: ["Device GPS", "उपकरणाचे GPS", "डिवाइस का GPS"],
  pin: ["Adjusted on map", "नकाशावर बदलले", "नक्शे पर बदला"],
  exif: ["From photo EXIF", "फोटोच्या EXIF मधून", "फोटो के EXIF से"],
  fromSpot: [
    "m from reported spot",
    "मी. नोंदवलेल्या ठिकाणापासून",
    "मी. दर्ज स्थान से",
  ],
  checkSpot: ["Check distance", "अंतर तपासा", "दूरी जाँचें"],
  confirmSpot: ["Confirm location", "ठिकाण निश्चित करा", "स्थान की पुष्टि करें"],
  submitPhoto: [
    "Request citizen confirmation",
    "नागरिकाची पुष्टी मागा",
    "नागरिक की पुष्टि माँगें",
  ],
  shareEta: ["Share ETA", "अपेक्षित वेळ कळवा", "अनुमानित समय भेजें"],
  saved: ["Saved", "जतन केले", "सहेजा गया"],
  edited: ["Unsaved edits", "बदल जतन केलेले नाहीत", "बदलाव सहेजे नहीं गए"],
  ready: ["Ready to confirm", "पुष्टीसाठी तयार", "पुष्टि के लिए तैयार"],
  viewAll: ["View all", "सर्व पहा", "सभी देखें"],
  refresh: ["Refresh", "पुन्हा लोड करा", "फिर लोड करें"],
  newsError: [
    "Could not load updates",
    "बातम्या लोड झाल्या नाहीत",
    "समाचार लोड नहीं हुए",
  ],
  resizeDraft: ["Resize report draft", "मसुद्याचा आकार बदला", "मसौदे का आकार बदलें"],
  draftTitle: ["Report draft", "तक्रार मसुदा", "शिकायत मसौदा"],
  draftSubtitle: [
    "Fills automatically as you chat. Everything stays editable.",
    "गप्पा मारताना आपोआप भरते. सर्व माहिती बदलता येते.",
    "बातचीत के साथ अपने आप भरता है। सब कुछ बदला जा सकता है।",
  ],
  progress: ["complete", "पूर्ण", "पूर्ण"],
  justFilled: ["Just filled", "आत्ता भरले", "अभी भरा"],
  description: ["Problem", "समस्या", "समस्या"],
  category: ["Service", "सेवा", "सेवा"],
  area: ["Area", "परिसर", "क्षेत्र"],
  urgency: ["Urgency", "तातडी", "तात्कालिकता"],
  affected: ["People affected", "प्रभावित लोक", "प्रभावित लोग"],
  usePin: ["Use this location", "हे ठिकाण वापरा", "इस स्थान का उपयोग करें"],
  placeSearch: [
    "Search town, village, road or landmark",
    "शहर, गाव, रस्ता किंवा खूण शोधा",
    "शहर, गाँव, सड़क या जगह खोजें",
  ],
  mapRoads: ["Streets", "रस्ते", "सड़कें"],
  noPlace: [
    "No match. Drop a pin on the map.",
    "जुळले नाही. नकाशावर पिन ठेवा.",
    "कोई मेल नहीं। नक्शे पर पिन लगाएँ।",
  ],
  pinTitle: ["Pin location", "ठिकाण निश्चित करा", "स्थान चिन्हित करें"],
  pinHint: [
    "Tap the map or drag the pin. The taluka is detected from the point.",
    "नकाशावर टॅप करा किंवा पिन हलवा. बिंदूवरून तालुका ओळखला जातो.",
    "नक्शे पर टैप करें या पिन खींचें। बिंदु से तालुका पहचाना जाता है।",
  ],
  useGps: ["Use current location", "माझे स्थान वापरा", "मेरा स्थान उपयोग करें"],
  clearPin: ["Clear pin", "पिन काढा", "पिन हटाएँ"],
  locality: ["Landmark / locality", "खूण / परिसर", "लैंडमार्क / मोहल्ला"],
  localityPlaceholder: [
    "Optional, e.g. near bus stand",
    "ऐच्छिक, उदा. बसथांब्याजवळ",
    "वैकल्पिक, जैसे बस स्टॉप के पास",
  ],
  pinSelected: ["Pinned", "पिन केले", "पिन किया"],
  noPin: ["No pin selected", "पिन निवडलेले नाही", "कोई पिन चुना नहीं"],
  outsideDistrict: [
    "Select a point inside Nanded district.",
    "नांदेड जिल्ह्यातील बिंदू निवडा.",
    "नांदेड जिले के भीतर बिंदु चुनें।",
  ],
  gpsTimeout: [
    "Location timed out. Retry or tap the map.",
    "स्थान मिळण्यास उशीर झाला. पुन्हा प्रयत्न करा किंवा नकाशावर टॅप करा.",
    "स्थान मिलने में देर हुई। फिर कोशिश करें या नक्शे पर टैप करें।",
  ],
  gpsDenied: [
    "Location permission denied. Tap the map instead.",
    "स्थान परवानगी नाकारली. त्याऐवजी नकाशावर टॅप करा.",
    "स्थान अनुमति अस्वीकृत। इसके बजाय नक्शे पर टैप करें।",
  ],
  gpsUnavailable: [
    "Location unavailable. Tap the map instead.",
    "स्थान उपलब्ध नाही. त्याऐवजी नकाशावर टॅप करा.",
    "स्थान उपलब्ध नहीं। इसके बजाय नक्शे पर टैप करें।",
  ],
  publicClusters: [
    "Public issue clusters (k≥3)",
    "सार्वजनिक समूह (k≥3)",
    "सार्वजनिक समूह (k≥3)",
  ],
  draftPin: ["Your pin", "तुमची पिन", "आपकी पिन"],
  routing: ["Routing", "वर्गीकरण", "रूटिंग"],
  protectedRoute: [
    "Protected / manual review",
    "गोपनीय / हस्त तपासणी",
    "गोपनीय / मैनुअल समीक्षा",
  ],
  standardRoute: ["Standard queue", "सामान्य रांग", "सामान्य कतार"],
  attachments: ["Attachments", "जोडपत्रे", "संलग्नक"],
  relatedNews: [
    "Related area news & updates",
    "परिसरातील संबंधित बातम्या व अद्यतने",
    "क्षेत्र की संबंधित खबरें व अपडेट",
  ],
  noNews: [
    "No related updates found for this area yet.",
    "या परिसरासाठी संबंधित अद्यतने अद्याप नाहीत.",
    "इस क्षेत्र के लिए संबंधित अपडेट अभी नहीं मिले।",
  ],
  officerVerified: ["Officer-verified", "अधिकाऱ्याने पडताळलेले", "अधिकारी-सत्यापित"],
  localNews: ["Local news", "स्थानिक बातमी", "स्थानीय समाचार"],
  syntheticDemo: ["Synthetic demo", "संकल्पित नमुना", "सिंथेटिक डेमो"],
  loadingNews: ["Loading updates…", "अद्यतने लोड होत आहेत…", "अपडेट लोड हो रहे हैं…"],
  similarFound: [
    "Similar issue found — Append Description",
    "सारखी समस्या सापडली — वर्णन जोडा",
    "मिलती-जुलती समस्या मिली — विवरण जोड़ें",
  ],
  similarHint: [
    "Add a short observation to an existing report or advisory, or keep filing a separate complaint.",
    "विद्यमान तक्रारीत किंवा सल्ल्यात छोटी नोंद जोडा, किंवा स्वतंत्र तक्रार दाखल करा.",
    "मौजूदा शिकायत या सलाह में छोटी टिप्पणी जोड़ें, या अलग शिकायत दर्ज करें।",
  ],
  yourCase: ["Your open case", "तुमची खुली तक्रार", "आपकी खुली शिकायत"],
  nearbyCase: ["Nearby open case", "जवळची खुली तक्रार", "आसपास की खुली शिकायत"],
  advisory: ["Active advisory", "सक्रिय सल्ला", "सक्रिय सलाह"],
  article: ["Local article", "स्थानिक लेख", "स्थानीय लेख"],
  appendPlaceholder: [
    "Add what you observed (masked before saving)",
    "तुम्ही पाहिलेले निरीक्षण लिहा (जतनापूर्वी लपवले जाईल)",
    "आपने जो देखा वह लिखें (सहेजने से पहले छिपाया जाएगा)",
  ],
  appendPreview: [
    "Preview before saving",
    "जतनापूर्वी पूर्वावलोकन",
    "सहेजने से पहले पूर्वावलोकन",
  ],
  appendToReport: [
    "Follow & append observation",
    "पाठपुरावा करा व नोंद जोडा",
    "फ़ॉलो करें व टिप्पणी जोड़ें",
  ],
  appendToOwn: ["Append to my case", "माझ्या तक्रारीत जोडा", "मेरी शिकायत में जोड़ें"],
  addToDraft: [
    "Add to draft description",
    "मसुद्याच्या वर्णनात जोडा",
    "मसौदा विवरण में जोड़ें",
  ],
  keepSeparate: [
    "Keep as separate complaint",
    "स्वतंत्र तक्रार ठेवा",
    "अलग शिकायत रखें",
  ],
  appended: ["Observation appended", "नोंद जोडली", "टिप्पणी जोड़ी गई"],
  photoUnresolved: [
    "Unresolved civic issue",
    "न सुटलेली नागरी समस्या",
    "अनसुलझी नागरिक समस्या",
  ],
  photoSuggest: ["Suggested from photo", "फोटोवरून सुचवले", "फोटो से सुझाया"],
  accept: ["Accept suggestions", "सूचना स्वीकारा", "सुझाव स्वीकारें"],
  dismiss: ["Dismiss", "वगळा", "खारिज करें"],
  confidence: ["Confidence", "विश्वासार्हता", "विश्वसनीयता"],
  hazards: ["Hazard flags", "धोक्याचे मुद्दे", "खतरे के संकेत"],
  extractedText: ["Text read from photo", "फोटोतील मजकूर", "फोटो से पढ़ा पाठ"],
  photoAnalyze: [
    "Analyze photo with AI",
    "फोटोचे AI विश्लेषण करा",
    "AI से फोटो का विश्लेषण करें",
  ],
  zoneOnlyNotice: [
    "Only the area is saved. Add an exact pin to help the officer find the spot.",
    "फक्त परिसर जतन केला आहे. अधिकाऱ्याला जागा सापडण्यासाठी नकाशावर पिन ठेवा.",
    "सिर्फ़ क्षेत्र सहेजा है। अधिकारी को जगह ढूँढने में मदद के लिए पिन लगाएँ।",
  ],
  photoGpsNote: [
    "If this photo has a local GPS location, it will fill the empty map pin. Check it before submitting.",
    "फोटोमध्ये जिल्ह्यातील GPS ठिकाण असल्यास रिकामी पिन आपोआप भरली जाईल. पाठवण्यापूर्वी तपासा.",
    "फ़ोटो में ज़िले की GPS लोकेशन है तो खाली पिन अपने आप भर जाएगी। भेजने से पहले जाँच लें।",
  ],
  photoPrivate: ["Attach privately", "खाजगीरित्या जोडा", "निजी रूप से संलग्न करें"],
  photoPrivateOff: [
    "Attach privately (AI analysis disabled)",
    "खाजगीरित्या जोडा (AI विश्लेषण बंद)",
    "निजी रूप से संलग्न करें (AI विश्लेषण बंद)",
  ],
  photoConsentTitle: [
    "Send this photo for AI analysis?",
    "AI विश्लेषणासाठी हा फोटो पाठवायचा?",
    "AI विश्लेषण के लिए यह फोटो भेजें?",
  ],
  photoConsentBody: [
    "The downscaled photo leaves this device and is sent to the configured provider (Gemini or OCR.space). Text and suggestions are masked before storage, and suggestions stay editable.",
    "कमी केलेला फोटो हे उपकरण सोडून निवडलेल्या प्रदात्याकडे (Gemini किंवा OCR.space) जातो. मजकूर व सूचना जतनापूर्वी लपवल्या जातात आणि सूचना बदलता येतात.",
    "छोटा किया गया फोटो इस डिवाइस से निकलकर चुने गए प्रदाता (Gemini या OCR.space) को जाता है। पाठ व सुझाव सहेजने से पहले छिपाए जाते हैं और सुझाव बदले जा सकते हैं।",
  ],
  photoConsentCheck: [
    "I consent to send this photo to the configured AI provider",
    "हा फोटो निवडलेल्या AI प्रदात्याकडे पाठवण्यास मी संमती देतो/देते",
    "मैं इस फोटो को चुने गए AI प्रदाता को भेजने की सहमति देता/देती हूँ",
  ],
  photoAnalyzing: [
    "Analyzing photo…",
    "फोटोचे विश्लेषण सुरू…",
    "फोटो का विश्लेषण हो रहा है…",
  ],
  photoFailed: [
    "Photo analysis failed. You can retry or attach privately.",
    "फोटो विश्लेषण अयशस्वी. पुन्हा प्रयत्न करा किंवा खाजगीरित्या जोडा.",
    "फोटो विश्लेषण विफल। फिर कोशिश करें या निजी रूप से संलग्न करें।",
  ],
  retry: ["Retry", "पुन्हा प्रयत्न", "फिर कोशिश करें"],
  showDraft: ["Open draft", "मसुदा उघडा", "मसौदा खोलें"],
  hideDraft: ["Hide draft", "मसुदा लपवा", "मसौदा छिपाएँ"],
  source: ["Source", "स्रोत", "स्रोत"],
  openMap: ["Open on map", "नकाशावर उघडा", "नक्शे पर खोलें"],
};

export type IntakeKey = keyof typeof words;
export function intakeText(lang: Locale, key: IntakeKey): string {
  const row = words[key];
  return row ? row[lang === "en" ? 0 : lang === "mr" ? 1 : 2] : key;
}

export function intakeLabelSet(lang: Locale): Record<IntakeKey, string> {
  return Object.fromEntries(
    Object.keys(words).map((key) => [key, intakeText(lang, key as IntakeKey)]),
  ) as Record<IntakeKey, string>;
}

export type DraftSlots = {
  selected_services?: string[];
  answers?: Record<string, string | number | boolean>;
  description?: string;
  category?: string;
  zone?: string;
  urgency?: string;
  affected?: number | null;
  lat?: number | null;
  lon?: number | null;
  locality?: string | null;
  location_precision?: string | null;
};

// Progress over the five required intake slots. Pinned location enriches zone
// but is not required, so a normal taluka-only draft still reaches 100%.
export function draftCompletion(d: DraftSlots) {
  const checks: [string, boolean][] = [
    ["description", (d.description ?? "").trim().length >= 2],
    ["category", !!d.category],
    ["zone", !!d.zone],
    ["urgency", !!d.urgency && d.urgency !== "unknown"],
    [
      "affected",
      typeof d.affected === "number" &&
        Number.isSafeInteger(d.affected) &&
        d.affected >= 1 &&
        d.affected <= 1_000_000,
    ],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([key]) => key);
  const filled = checks.length - missing.length;
  return {
    filled,
    total: checks.length,
    percent: Math.round((filled / checks.length) * 100),
    missing,
    complete: missing.length === 0,
  };
}

const SLOT_KEYS = [
  "selected_services",
  "answers",
  "description",
  "category",
  "zone",
  "urgency",
  "affected",
  "lat",
  "lon",
  "locality",
  "location_precision",
] as const;

export function changedSlots(
  previous: DraftSlots,
  next: DraftSlots,
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const key of SLOT_KEYS) {
    if (
      JSON.stringify(previous[key] ?? null) !==
      JSON.stringify(next[key] ?? null)
    )
      out[key] = true;
  }
  return out;
}

export function urgencyNote(
  estimate: { source: "model" | "rules"; factors: string[] },
  lang: Locale,
) {
  const labels: Record<string, string[]> = {
    model: ["AI estimate", "AI अंदाज", "AI अनुमान"],
    rules: ["Automatic estimate", "स्वयंचलित अंदाज", "स्वचालित अनुमान"],
    issue: ["Issue type", "समस्येचा प्रकार", "समस्या का प्रकार"],
    people: ["People affected", "प्रभावित लोक", "प्रभावित लोग"],
    hazard: ["Hazard", "धोका", "खतरा"],
    demoNews: ["Demo news", "नमुना बातमी", "नमूना समाचार"],
    news: ["Recent local news", "स्थानिक बातम्या", "स्थानीय समाचार"],
    advisory: ["Verified advisory", "पडताळलेली सूचना", "सत्यापित सूचना"],
    priority: ["Service priority", "सेवेचे प्राधान्य", "सेवा प्राथमिकता"],
  };
  return [estimate.source, ...estimate.factors]
    .map((key) => labels[key]?.[lang === "en" ? 0 : lang === "mr" ? 1 : 2])
    .filter(Boolean)
    .join(" · ");
}

export function advisoryState(lang: Locale, status: string) {
  const k = intakeLabelSet(lang);
  return (
    (
      {
        SCHEDULED: k.scheduled,
        CANCELLED: k.cancelled,
        IN_PROGRESS: ["In progress", "काम सुरू", "कार्य जारी"][
          lang === "en" ? 0 : lang === "mr" ? 1 : 2
        ],
        DELAYED: ["Delayed", "विलंब", "देरी"][
          lang === "en" ? 0 : lang === "mr" ? 1 : 2
        ],
        RESOLVED: ["Resolved", "निराकरण झाले", "समाधान हुआ"][
          lang === "en" ? 0 : lang === "mr" ? 1 : 2
        ],
      } as Record<string, string>
    )[status] ?? k.officerVerified
  );
}

const MODE_LABELS: Record<string, [string, string, string]> = {
  news: ["News & updates", "बातम्या व अद्यतने", "समाचार व अपडेट"],
  region: ["Area status", "परिसर स्थिती", "क्षेत्र स्थिति"],
  issues: ["People's issues", "लोकांच्या समस्या", "लोगों की समस्याएँ"],
  join: ["Similar issues", "सारख्या तक्रारी", "समान शिकायतें"],
  report: ["Report a problem", "तक्रार नोंदवा", "शिकायत दर्ज करें"],
  help: ["How to ask", "काय विचारू शकता", "क्या पूछ सकते हैं"],
  vision: ["From photo", "फोटोवरून", "फ़ोटो से"],
  case: ["Case status", "तक्रार स्थिती", "शिकायत स्थिति"],
  policy: ["Service timelines", "सेवा कालमर्यादा", "सेवा समयसीमा"],
  radar: ["SLA risk", "मुदत जोखीम", "समयसीमा जोखिम"],
  proof: ["Proof check", "पुरावा तपासणी", "प्रमाण जाँच"],
  timeline: ["Timeline", "घटनाक्रम", "समयरेखा"],
  draft: ["Report draft", "तक्रार मसुदा", "शिकायत मसौदा"],
};

export function modeLabel(
  mode: string | undefined,
  lang: Locale,
): string | null {
  if (!mode || mode === "saved" || mode === "confirmation") return null;
  const idx = lang === "en" ? 0 : lang === "mr" ? 1 : 2;
  const row = MODE_LABELS[mode] ?? MODE_LABELS.draft;
  return row[idx];
}
