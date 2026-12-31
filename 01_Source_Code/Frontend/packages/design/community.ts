import type { Locale } from "./index";
const words = {
  peers: [
    "Only repairs reported by other citizens qualify. Your own cases stay in your history.",
    "इतर नागरिकांच्या तक्रारींवरील दुरुस्तीच तपासता येते. आपल्या तक्रारी इतिहासात दिसतील.",
    "केवल दूसरे नागरिकों की शिकायतों की मरम्मत जाँचें। अपनी शिकायतें इतिहास में देखें।",
  ],
  continuity: [
    "Points, ranking preferences and recognition carry over when the policy changes.",
    "धोरण बदलले तरी गुण, क्रमवारीची निवड आणि गौरव कायम राहतात.",
    "नीति बदलने पर अंक, रैंकिंग की पसंद और सम्मान बने रहते हैं।",
  ],
  activePolicy: ["Active policy", "सध्याचे धोरण", "वर्तमान नीति"],
  earlier: [
    "Earlier repair · Reviewed under",
    "पूर्वीची दुरुस्ती · तपासणी धोरण",
    "पुरानी मरम्मत · समीक्षा नीति",
  ],
  enrolled: [
    "Enrolled in local ranking",
    "स्थानिक यादीत नोंदणी झाली",
    "स्थानीय सूची में शामिल",
  ],

  champions: ["Civic Champions", "नागरी नायक", "नागरिक नायक"],
  earn: [
    "Earn 20 points when a supervisor verifies an incomplete repair on another citizen’s case and reopens it. Send a fresh site photo and a short note.",
    "इतर नागरिकांच्या तक्रारीसाठी नवीन फोटो आणि थोडक्यात माहिती पाठवा. पर्यवेक्षकांनी अपूर्ण काम तपासून तक्रार पुन्हा उघडल्यास २० गुण मिळवा.",
    "दूसरे नागरिक की शिकायत के लिए नई फोटो और छोटा विवरण भेजें। पर्यवेक्षक द्वारा अधूरा काम जाँचकर शिकायत दोबारा खोलने पर २० अंक पाएँ।",
  ],
  impact: ["Repairs reopened", "पुन्हा उघडलेली कामे", "दोबारा खोले गए काम"],
  allZones: ["All localities", "सर्व तालुके", "सभी क्षेत्र"],
  after: [
    "Officer’s completion photo",
    "अधिकाऱ्यांचा काम पूर्ण झाल्याचा फोटो",
    "अधिकारी की काम पूरा होने की फोटो",
  ],
  localModel: ["Local AI", "स्थानिक एआय", "स्थानीय एआई"],
  terms: ["Category keywords", "वर्गाचे शब्द", "श्रेणी के शब्द"],
  screened: [
    "Distinct photo · Note matches category",
    "वेगळा फोटो · नोंद योग्य वर्गात",
    "अलग फोटो · विवरण श्रेणी से मेल खाता है",
  ],
  near: ["Photo GPS near site", "फोटोचे GPS स्थळाजवळ", "फोटो का GPS स्थल के पास"],
  unavailable: [
    "GPS unavailable · Verify location on site",
    "GPS उपलब्ध नाही · स्थळ तपासा",
    "GPS उपलब्ध नहीं · स्थल जाँचें",
  ],
  sample: ["Demo repair", "नमुना दुरुस्ती", "नमूना मरम्मत"],
  mismatch: [
    "Describe the specific defect in this category.",
    "या वर्गातील नेमका दोष लिहा.",
    "इस श्रेणी की खास समस्या लिखें।",
  ],
  distance: [
    "Use a photo taken at this repair site. Check its GPS.",
    "दुरुस्तीच्या ठिकाणचा फोटो वापरा. GPS तपासा.",
    "मरम्मत स्थल की फोटो दें। GPS जाँचें।",
  ],
  retry: [
    "A rejection pauses new reports for 10 minutes. Limit of five submissions per day.",
    "नकारानंतर १० मिनिटे थांबा. दिवसाला पाच नोंदी.",
    "अस्वीकृति के बाद १० मिनट रुकें। प्रतिदिन पाँच रिपोर्ट।",
  ],

  recognition: ["Local recognition", "स्थानिक गौरव", "स्थानीय सम्मान"],
  noLeaders: [
    "No eligible participants yet",
    "अद्याप पात्र सहभागी नाहीत",
    "अभी कोई पात्र प्रतिभागी नहीं है",
  ],
  title: ["Check completed work", "पूर्ण झालेली कामे तपासा", "पूरे हुए काम जाँचें"],
  flag: [
    "Verify work / Flag incomplete",
    "या दुरुस्तीची समस्या कळवा",
    "इस मरम्मत की समस्या बताएं",
  ],
  area: ["Locality", "तालुका", "क्षेत्र"],
  previous: ["Previous", "मागील", "पिछला"],
  next: ["Next", "पुढील", "अगला"],
  review: [
    "Verify repair reports",
    "दुरुस्तीच्या तक्रारी तपासा",
    "मरम्मत की शिकायतें जाँचें",
  ],
  empty: [
    "No repairs to check here",
    "येथे तपासण्यासाठी कामे नाहीत",
    "यहाँ जाँचने के लिए काम नहीं हैं",
  ],
  incomplete: ["Incomplete repair", "अपूर्ण दुरुस्ती", "अधूरी मरम्मत"],
  recurring: ["Problem persists", "समस्या कायम आहे", "समस्या जारी है"],
  observation: [
    "What did you observe? At least 15 characters. Omit personal details.",
    "काय दिसले? किमान १५ अक्षरे. वैयक्तिक तपशील टाळा.",
    "क्या देखा? कम से कम १५ अक्षर। निजी जानकारी न दें।",
  ],
  evidence: [
    "New photo · JPEG or PNG, up to 5 MB",
    "नवीन फोटो · JPEG किंवा PNG, ५ MB पर्यंत",
    "नई फोटो · JPEG या PNG, ५ MB तक",
  ],
  consent: [
    "I consent to private review of this observation and photo.",
    "माहिती व फोटोच्या खाजगी तपासणीस माझी संमती आहे.",
    "मैं जानकारी और फोटो की निजी समीक्षा के लिए सहमत हूँ।",
  ],
  explain: [
    "20 points for a verified finding. Automated screening comes first. A supervisor must check the site. Only one award per repair attempt.",
    "पडताळणी झाल्यास २० गुण. प्राथमिक स्वयंचलित तपासणीनंतर पर्यवेक्षकांनी स्थळ तपासणे आवश्यक आहे. प्रत्येक दुरुस्तीसाठी एकच बक्षीस.",
    "सत्यापन पर २० अंक। स्वचालित जाँच के बाद पर्यवेक्षक को स्थल जाँचना होगा। हर मरम्मत पर केवल एक पुरस्कार।",
  ],
  send: ["Submit for verification", "तपासणीसाठी पाठवा", "जाँच के लिए भेजें"],
  submittedCheck: [
    "Submitted for review · No points yet",
    "तपासणीसाठी पाठवले · अद्याप गुण नाहीत",
    "जाँच के लिए भेजा · अभी कोई अंक नहीं",
  ],
  pending: ["Pending review", "तपासणी बाकी", "समीक्षा बाकी"],
  submitted: ["Already reported", "आधीच नोंदवले", "पहले ही दर्ज है"],
  field: [
    "I independently checked the site and evidence.",
    "मी स्थळ व पुरावे स्वतंत्रपणे तपासले आहेत.",
    "मैंने स्थल और साक्ष्य की स्वतंत्र जाँच की है।",
  ],
  verify: [
    "Confirm defect and reopen",
    "दोष मान्य करून पुन्हा उघडा",
    "दोष की पुष्टि कर फिर खोलें",
  ],
  reject: ["Reject finding", "नोंद नाकारा", "रिपोर्ट अस्वीकार करें"],
  confirmed: [
    "Verified · Case reopened",
    "पडताळले · तक्रार पुन्हा उघडली",
    "सत्यापित · शिकायत फिर खुली",
  ],
  rejected: [
    "Rejected · No points",
    "नाकारले · गुण नाहीत",
    "अस्वीकृत · कोई अंक नहीं",
  ],
  superseded: ["Already reopened", "आधीच पुन्हा उघडले", "पहले ही फिर खुली"],
  history: ["My reports", "माझ्या नोंदी", "मेरी रिपोर्ट"],
  points: ["Points", "गुण", "अंक"],
  top: ["Civic Champions · Top", "नागरी नायक · अव्वल", "नागरिक नायक · शीर्ष"],
  privacy: [
    "Opt in to appear under a random code. Citizen rankings appear from three participants.",
    "यादीत यादृच्छिक कोडने दिसण्यासाठी संमती द्या. तीन सहभागी झाल्यावर यादी दिसेल.",
    "सूची में एक कोड से दिखने के लिए सहमति दें। तीन प्रतिभागियों से सूची दिखेगी।",
  ],
  join: [
    "Join local ranking",
    "स्थानिक यादीत सहभागी व्हा",
    "स्थानीय सूची में शामिल हों",
  ],
  leave: ["Leave local ranking", "यादीतून बाहेर पडा", "सूची से हटें"],
  savedChoice: ["Preference saved", "निवड जतन केली", "पसंद सहेजी"],
  you: ["You", "तुम्ही", "आप"],
  recognise: [
    "Record local recognition",
    "स्थानिक गौरव नोंदवा",
    "स्थानीय सम्मान दर्ज करें",
  ],
  honoured: [
    "Local recognition recorded",
    "स्थानिक गौरव नोंदवला",
    "स्थानीय सम्मान दर्ज हुआ",
  ],
  demo: [
    "Demo recognition only. No official award or payment.",
    "केवळ प्रात्यक्षिक. अधिकृत पुरस्कार किंवा पैसे नाहीत.",
    "केवल डेमो। कोई आधिकारिक पुरस्कार या भुगतान नहीं।",
  ],
  checkPhoto: [
    "Select a JPEG or PNG under 5 MB",
    "५ MB पर्यंत JPEG किंवा PNG निवडा",
    "५ MB तक JPEG या PNG चुनें",
  ],
  screenFailed: [
    "Use a clear new photo and describe the defect without personal details.",
    "स्पष्ट नवीन फोटो द्या आणि वैयक्तिक तपशील वगळून दोष सांगा.",
    "साफ नई फोटो दें और निजी जानकारी के बिना समस्या बताएं।",
  ],
  checkConflict: [
    "Already used or changed. Refresh and check the report and photo.",
    "आधीच वापरले किंवा बदलले. नोंद व फोटो पुन्हा तपासा.",
    "पहले उपयोग हुआ या बदल गया। रिपोर्ट और फोटो फिर जाँचें।",
  ],
  checkLimit: [
    "Report limit reached. Try later.",
    "नोंद मर्यादा संपली. नंतर प्रयत्न करा.",
    "रिपोर्ट सीमा पूरी हुई। बाद में प्रयास करें।",
  ],
  checkError: [
    "Could not complete this request. Refresh and try again.",
    "विनंती पूर्ण झाली नाही. पुन्हा प्रयत्न करा.",
    "अनुरोध पूरा नहीं हुआ। फिर प्रयास करें।",
  ],
  noRepair: [
    "No eligible repair for this reference",
    "या क्रमांकासाठी पात्र काम नाही",
    "इस संदर्भ के लिए पात्र काम नहीं है",
  ],
  refresh: ["Refresh", "पुन्हा लोड करा", "फिर लोड करें"],
  close: ["Close", "बंद करा", "बंद करें"],
  back: ["Back", "मागे", "वापस"],
} as const;
export function communityText(lang: Locale) {
  return (key: keyof typeof words) =>
    words[key][lang === "en" ? 0 : lang === "mr" ? 1 : 2];
}
