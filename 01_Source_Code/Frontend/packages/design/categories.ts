import type { Locale } from "./index";

type Row = readonly [string, string, string];
const pick = (row: Row, lang: Locale) =>
  row[lang === "en" ? 0 : lang === "mr" ? 1 : 2];

// Mirrors services/api/app/i18n.py CATEGORY_LABELS (C001-C030).
export const categoryLabels: Record<string, Row> = {
  water: ["Water supply", "पाणीपुरवठा", "जल आपूर्ति"],
  other: ["Other civic issue", "इतर नागरी समस्या", "अन्य नागरिक समस्या"],
  receipt: ["Digital receipt", "डिजिटल पावती", "डिजिटल रसीद"],
  harassment: ["Harassment", "छळ", "उत्पीड़न"],
  anonymous: ["Anonymous report", "निनावी तक्रार", "गुमनाम शिकायत"],
  C001: ["Potholes / damaged roads", "खड्डे / खराब रस्ते", "गड्ढे / खराब सड़कें"],
  C002: [
    "Footpath / sidewalk damage",
    "पदपथ / फूटपाथ खराब",
    "फुटपाथ / साइडवॉक क्षतिग्रस्त",
  ],
  C003: ["Pipeline leakage", "पाइपलाइन गळती", "पाइपलाइन रिसाव"],
  C004: ["Irregular water supply", "अनियमित पाणीपुरवठा", "अनियमित जल आपूर्ति"],
  C005: [
    "Water quality concern",
    "पाण्याची गुणवत्ता तक्रार",
    "पानी की गुणवत्ता संबंधी शिकायत",
  ],
  C006: ["Missed waste collection", "कचरा संकलन चुकले", "कचरा संग्रहण छूट गया"],
  C007: ["Open dumping / litter", "उघड्यावर कचरा टाकणे", "खुले में कचरा फेंकना"],
  C008: ["Blocked drainage", "गटार अडलेले", "नाली अवरुद्ध"],
  C009: ["Streetlight not working", "पथदिवे बंद", "स्ट्रीट लाइट बंद"],
  C010: [
    "Exposed wire / electrical hazard",
    "उघड्या तारा / विद्युत धोका",
    "खुली तारें / बिजली का खतरा",
  ],
  C011: [
    "Public health centre facility issue",
    "आरोग्य केंद्र सुविधा तक्रार",
    "सार्वजनिक स्वास्थ्य केंद्र सुविधा समस्या",
  ],
  C012: [
    "Unsafe public sanitation condition",
    "अस्वच्छ सार्वजनिक स्वच्छता",
    "असुरक्षित सार्वजनिक स्वच्छता स्थिति",
  ],
  C013: [
    "Delayed certificate / record service",
    "प्रमाणपत्र / नोंद सेवा उशिरा",
    "प्रमाणपत्र / रिकॉर्ड सेवा में देरी",
  ],
  C014: [
    "Land record correction request",
    "जमीन नोंद दुरुस्ती विनंती",
    "भूमि रिकॉर्ड सुधार अनुरोध",
  ],
  C015: [
    "Gram panchayat service issue",
    "ग्रामपंचायत सेवा तक्रार",
    "ग्राम पंचायत सेवा समस्या",
  ],
  C016: [
    "Public park / public space maintenance",
    "सार्वजनिक उद्यान / जागा देखभाल",
    "सार्वजनिक पार्क / स्थान रखरखाव",
  ],
  C017: [
    "Women safety / harassment concern",
    "महिला सुरक्षा / छळ तक्रार",
    "महिला सुरक्षा / उत्पीड़न शिकायत",
  ],
  C018: [
    "Child safety / protection concern",
    "बाल सुरक्षा तक्रार",
    "बाल सुरक्षा / संरक्षण शिकायत",
  ],
  C019: [
    "Welfare scheme application delay",
    "कल्याण योजना अर्ज उशिरा",
    "कल्याण योजना आवेदन में देरी",
  ],
  C020: [
    "Government school infrastructure issue",
    "सरकारी शाळा पायाभूत सुविधा",
    "सरकारी स्कूल बुनियादी ढांचा समस्या",
  ],
  C021: [
    "Bus stop / public transport facility issue",
    "बसथांबा / सार्वजनिक वाहतूक सुविधा",
    "बस स्टॉप / सार्वजनिक परिवहन सुविधा समस्या",
  ],
  C022: [
    "Agricultural extension service request",
    "कृषी विस्तार सेवा विनंती",
    "कृषि विस्तार सेवा अनुरोध",
  ],
  C023: [
    "Irrigation support / canal maintenance",
    "सिंचन मदत / कालवा देखभाल",
    "सिंचाई सहायता / नहर रखरखाव",
  ],
  C024: [
    "Veterinary service access issue",
    "पशुवैद्यकीय सेवा तक्रार",
    "पशु चिकित्सा सेवा समस्या",
  ],
  C025: [
    "Ration shop service grievance",
    "धान्य दुकान सेवा तक्रार",
    "राशन दुकान सेवा शिकायत",
  ],
  C026: [
    "Threat / immediate public safety concern",
    "धमकी / तात्काळ सार्वजनिक सुरक्षा",
    "धमकी / तत्काल सार्वजनिक सुरक्षा खतरा",
  ],
  C027: [
    "Localised flooding / storm damage",
    "स्थानिक पूर / वादळ नुकसान",
    "स्थानीय बाढ़ / तूफान क्षति",
  ],
  C028: [
    "Complaint routed to wrong department",
    "तक्रार चुकीच्या विभागाकडे",
    "शिकायत गलत विभाग को भेजी गई",
  ],
  C029: [
    "Repeated unresolved civic issue",
    "वारंवार न सुटलेली नागरी समस्या",
    "बार-बार हल न हुई नागरिक समस्या",
  ],
  C030: [
    "Confidential medical-service access concern",
    "गोपनीय वैद्यकीय सेवा प्रवेश तक्रार",
    "गोपनीय चिकित्सा सेवा पहुँच शिकायत",
  ],
};

export function categoryText(code: string, lang: Locale, fallback = "") {
  const row = categoryLabels[code];
  return row ? pick(row, lang) : fallback || code;
}

const urgencyLabels: Record<string, Row> = {
  unknown: ["Unknown", "अज्ञात", "अज्ञात"],
  low: ["Low", "कमी", "कम"],
  normal: ["Normal", "सामान्य", "सामान्य"],
  high: ["Urgent", "तातडीचे", "तुरंत"],
};

export function urgencyText(level: string, lang: Locale) {
  const row = urgencyLabels[level];
  return row ? pick(row, lang) : level;
}
