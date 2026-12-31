import type { Locale } from "./index";

type Row = readonly [string, string, string];
const pick = (row: Row, lang: Locale) =>
  row[lang === "en" ? 0 : lang === "mr" ? 1 : 2];

export const voiceLabels = {
  speak: ["Read aloud", "मोठ्याने वाचा", "पढ़कर सुनाएँ"],
  stop: ["Stop", "थांबा", "रोकें"],
  autoSpeak: ["Auto-speak replies", "उत्तरे आपोआप वाचा", "उत्तर अपने आप पढ़ें"],
  quickFill: ["Quick answers", "झटपट उत्तरे", "झटपट जवाब"],
} as const;
export type VoiceLabelKey = keyof typeof voiceLabels;
export function voiceLabel(key: VoiceLabelKey, lang: Locale) {
  return pick(voiceLabels[key], lang);
}

const errors = {
  startNew: [
    "Start a new conversation for a new complaint.",
    "नवीन तक्रारीसाठी नवीन संवाद सुरू करा.",
    "नई शिकायत के लिए नई बातचीत शुरू करें।",
  ],
  joined: [
    "You have already joined this complaint.",
    "तुम्ही या तक्रारीत आधीच सहभागी आहात.",
    "आप इस शिकायत से पहले ही जुड़ चुके हैं।",
  ],
  conflict: [
    "Something changed. Refresh and try again.",
    "काहीतरी बदलले आहे. रिफ्रेश करून पुन्हा प्रयत्न करा.",
    "कुछ बदल गया है। रीफ़्रेश करके फिर कोशिश करें।",
  ],
  limit: [
    "Message limit reached. Wait before sending another message.",
    "संदेश मर्यादा पूर्ण झाली. पुढील संदेशापूर्वी थांबा.",
    "संदेश सीमा पूर्ण हो गई। अगला संदेश भेजने से पहले रुकें।",
  ],
  voiceUnavailable: [
    "Voice is unavailable. Use text instead.",
    "आवाज उपलब्ध नाही. त्याऐवजी मजकूर वापरा.",
    "आवाज़ उपलब्ध नहीं है। इसके बजाय टेक्स्ट लिखें।",
  ],
  noText: [
    "No readable text. Describe the issue or record a voice report.",
    "मजकूर मिळाला नाही. समस्या सांगा किंवा आवाज नोंदवा.",
    "पढ़ने योग्य टेक्स्ट नहीं मिला। समस्या बताएँ या आवाज़ रिकॉर्ड करें।",
  ],
  upload: [
    "Attach a JPEG or PNG photo up to 5 MB.",
    "5 MB पर्यंत JPEG किंवा PNG फोटो जोडा.",
    "5 MB तक JPEG या PNG फ़ोटो जोड़ें।",
  ],
  network: [
    "Could not reach the server. Check connection and try again.",
    "सर्व्हरशी संपर्क होऊ शकला नाही. कनेक्शन तपासा.",
    "सर्वर से संपर्क नहीं हो सका। कनेक्शन जाँचें।",
  ],
} as const satisfies Record<string, Row>;

const exact: Record<string, Row> = {
  "start a new chat": errors.startNew,
  "Already joined": errors.joined,
  "conflict, retry": errors.conflict,
  "Message limit reached. Wait before sending another message.": errors.limit,
  "voice unavailable, type instead": errors.voiceUnavailable,
  "unable to transcribe": errors.voiceUnavailable,
  "No readable text. Describe the issue or record a voice report.":
    errors.noText,
  "5 MB maximum": errors.upload,
  "Upload stalled": errors.network,
  "Upload empty": errors.network,
  "Failed to fetch": errors.network,
  Unavailable: errors.network,
};

const LIMIT_CODES =
  /^(?:cooldown|unanswered|hourly|episode|daily|callback_limit|escalation_limit)$/;

export function localizeError(message: string, lang: Locale, code?: string) {
  if (code && LIMIT_CODES.test(code)) return pick(errors.limit, lang);
  const row = exact[message];
  return row ? pick(row, lang) : message;
}
