import type { Locale } from "./index";
import type { Client, Ticket, PassportEntry } from "../contracts";
import { radarPalette, rankedRisk } from "../contracts";
import { talukaName } from "./nandedMap";
const phrases = {
  reduceMotion: ["Reduce motion", "हालचाल कमी करा", "गति कम करें"],
  noPublicQueue: [
    "No public queue in this area",
    "या परिसरात सार्वजनिक तक्रार रांग नाही",
    "इस क्षेत्र में सार्वजनिक कतार नहीं है",
  ],
  noStaff: ["No matching staff", "जुळणारे कर्मचारी नाहीत", "कोई कर्मचारी नहीं मिला"],
  expandDepts: ["Show all departments", "सर्व विभाग पहा", "सभी विभाग देखें"],
  collapseDepts: ["Show fewer", "कमी दाखवा", "कम दिखाएँ"],
  activeUpdates: ["Active advisories", "सक्रिय सूचना", "सक्रिय सूचनाएँ"],
  departmentHead: ["Department head", "विभागप्रमुख", "विभाग प्रमुख"],
  districtOffice: ["District administration", "जिल्हा प्रशासन", "जिला प्रशासन"],
  checkRoute: ["Check department", "विभाग तपासा", "विभाग जाँचें"],
  useSuggestion: ["Use suggestion", "सूचना वापरा", "सुझाव अपनाएँ"],
  routing: ["Review routing", "विभाग तपासा", "विभाग की जाँच करें"],
  transferCase: ["Confirm transfer", "बदल निश्चित करा", "बदलाव की पुष्टि करें"],
  transferNote: [
    "The receiving team must review this case. The deadline stays the same. Changing departments ends callback access.",
    "नवीन पथक तक्रार तपासेल. मुदत बदलणार नाही. विभाग बदलल्यास संपर्काची परवानगी संपेल.",
    "नई टीम शिकायत की समीक्षा करेगी। समय सीमा वही रहेगी। विभाग बदलने पर संपर्क की अनुमति समाप्त होगी।",
  ],
  noCoverage: [
    "No local officer or supervisor listed. Admin review will be needed.",
    "स्थानिक अधिकारी किंवा पर्यवेक्षक नाही. प्रशासकाने तपासणे आवश्यक आहे.",
    "स्थानीय अधिकारी या पर्यवेक्षक नहीं है। प्रशासक की समीक्षा ज़रूरी होगी।",
  ],
  destination: ["Receiving department", "स्वीकारणारा विभाग", "प्राप्तकर्ता विभाग"],
  transferred: ["Sent for review", "तपासणीसाठी पाठवले", "समीक्षा के लिए भेजा"],
  loadAdmin: [
    "Loading departments…",
    "विभाग लोड होत आहेत…",
    "विभाग लोड हो रहे हैं…",
  ],
  failedAdmin: [
    "Could not refresh departments",
    "विभाग अद्ययावत करता आले नाहीत",
    "विभाग अपडेट नहीं हो सके",
  ],
  staffScope: [
    "Shared queue totals by department and area",
    "विभाग व परिसरानुसार सामायिक तक्रारी",
    "विभाग और क्षेत्र की साझा शिकायतें",
  ],
  adminOperations: ["Admin operations", "प्रशासकीय व्यवस्था", "प्रशासनिक संचालन"],
  adminOverview: ["District overview", "जिल्हा आढावा", "जिला अवलोकन"],
  allDepartments: ["All departments", "सर्व विभाग", "सभी विभाग"],
  allAreas: ["All areas", "सर्व परिसर", "सभी क्षेत्र"],
  departmentFilter: ["Department", "विभाग", "विभाग"],
  areaFilter: ["Area", "परिसर", "क्षेत्र"],
  team: ["Staff and leads", "कर्मचारी व प्रमुख", "स्टाफ़ और प्रमुख"],
  openCases: ["Open cases", "खुल्या तक्रारी", "खुली शिकायतें"],
  resolvedCases: ["Awaiting confirmation", "पुष्टीची प्रतीक्षा", "पुष्टि बाकी"],
  closedCases: ["Closed cases", "बंद तक्रारी", "बंद शिकायतें"],
  protectedPrivate: [
    "Protected review (private)",
    "गोपनीय तपासणी (खाजगी)",
    "गोपनीय समीक्षा (निजी)",
  ],
  caseLoad: ["Open workload", "खुला भार", "खुला कार्यभार"],
  roleAdmin: ["Admin", "प्रशासक", "प्रशासक"],
  roleOfficer: ["Officer", "अधिकारी", "अधिकारी"],
  roleSupervisor: ["Supervisor", "पर्यवेक्षक", "पर्यवेक्षक"],
  roleReviewer: ["Reviewer", "तपासक", "समीक्षक"],
  roleDepartmentHead: ["Department head", "विभागप्रमुख", "विभाग प्रमुख"],
  roleDistrict: ["District administration", "जिल्हा प्रशासन", "जिला प्रशासन"],
  roleLocalLeader: ["Local leader", "स्थानिक प्रमुख", "स्थानीय प्रमुख"],

  delayed: ["Overdue", "मुदत संपली", "समय सीमा पार"],
  pre_breach: [
    "Due within four hours",
    "चार तासांत मुदत संपेल",
    "चार घंटे में समय सीमा समाप्त होगी",
  ],
  breach: [
    "Overdue · Supervisor queue",
    "मुदत संपली · पर्यवेक्षकांकडे",
    "समय सीमा पार · पर्यवेक्षक के पास",
  ],
  department_escalation: [
    "24h overdue · Department head",
    "२४ तास विलंब · विभागप्रमुख",
    "२४ घंटे की देरी · विभाग प्रमुख",
  ],
  district_escalation: [
    "48h overdue · District administration",
    "४८ तास विलंब · जिल्हा प्रशासन",
    "४८ घंटे की देरी · जिला प्रशासन",
  ],
  mandatory_review: [
    "72h overdue · Administrative review",
    "७२ तास विलंब · प्रशासकीय तपासणी",
    "७२ घंटे की देरी · प्रशासनिक समीक्षा",
  ],
  protectedDelay: [
    "Overdue · Protected review",
    "मुदत संपली · गोपनीय तपासणी",
    "समय सीमा पार · गोपनीय समीक्षा",
  ],
  delay_update: [
    "Revised completion estimate",
    "सुधारित अंदाजित वेळ",
    "संशोधित अनुमानित समय",
  ],
  admin_review: [
    "Administrative review recorded",
    "प्रशासकीय तपासणी नोंदवली",
    "प्रशासनिक समीक्षा दर्ज हुई",
  ],
  delayReason: ["Reason for delay", "विलंबाचे कारण", "देरी का कारण"],
  materials: ["Awaiting materials", "साहित्याची प्रतीक्षा", "सामग्री की प्रतीक्षा"],
  access: ["Site access blocked", "स्थळी प्रवेश बंद", "स्थल पर प्रवेश बाधित"],
  weather: ["Unsafe weather", "प्रतिकूल हवामान", "खराब मौसम"],
  coordination: [
    "Awaiting another team",
    "दुसऱ्या पथकाची प्रतीक्षा",
    "दूसरी टीम की प्रतीक्षा",
  ],
  inspection: ["Inspection pending", "पाहणी बाकी", "निरीक्षण बाकी"],
  delayHours: ["Hours from now", "आतापासून किती तास", "अब से कितने घंटे"],
  saveDelay: ["Share revised estimate", "सुधारित वेळ कळवा", "संशोधित समय साझा करें"],
  awaitingDelay: [
    "A reason and a new estimate are required",
    "कारण व नवीन वेळ आवश्यक आहे",
    "कारण और नया समय आवश्यक है",
  ],
  awaitingReview: [
    "Completion requires review",
    "काम पूर्ण करण्यापूर्वी तपासणी आवश्यक",
    "काम पूरा करने से पहले समीक्षा आवश्यक",
  ],
  signReview: [
    "Accept delay plan after review",
    "तपासणीनंतर सुधारित योजना मान्य करा",
    "समीक्षा के बाद संशोधित योजना स्वीकार करें",
  ],
  acknowledge: ["Acknowledge alert", "सूचना मिळाली", "सूचना स्वीकार करें"],
  queueOnly: [
    "Internal demo queues only",
    "फक्त अंतर्गत डेमो यादी",
    "केवल आंतरिक डेमो सूची",
  ],

  telegramLink: ["Connect Telegram", "Telegram जोडा", "Telegram जोड़ें"],
  telegramStop: ["Disconnect Telegram", "Telegram बंद करा", "Telegram हटाएँ"],
  telegramCancel: ["Cancel code", "कोड रद्द करा", "कोड रद्द करें"],
  telegramInfo: [
    "Send privately within 5 min to enable chat and case alerts. Use fictional details only.",
    "चॅट व सूचनांसाठी ५ मिनिटांत खाजगी संदेश पाठवा. फक्त काल्पनिक माहिती वापरा.",
    "चैट और सूचनाओं के लिए ५ मिनट में निजी संदेश भेजें। केवल काल्पनिक जानकारी दें।",
  ],

  bell: ["Notifications", "सूचना", "सूचनाएँ"],
  unread: ["Unread", "न वाचलेल्या", "अपठित"],
  replied: ["Officer replied", "अधिकाऱ्यांचे उत्तर आले", "अधिकारी ने जवाब दिया"],
  botReply: ["New chat reply", "नवीन उत्तर आले", "नया जवाब आया"],
  resolved: ["Case resolved", "तक्रार सोडवली", "शिकायत हल हुई"],
  reopened: ["Case reopened", "तक्रार पुन्हा उघडली", "शिकायत फिर खुली"],
  escalated: [
    "Case escalated",
    "तक्रार वरिष्ठांकडे पाठवली",
    "शिकायत वरिष्ठ अधिकारी को भेजी गई",
  ],
  share: ["Share tracking link", "मागोवा लिंक शेअर करा", "ट्रैकिंग लिंक साझा करें"],
  copied: ["Link copied", "लिंक कॉपी केली", "लिंक कॉपी हुई"],
  qr: ["Tracking QR code", "मागोवा क्यूआर कोड", "ट्रैकिंग क्यूआर कोड"],
  dismiss: ["Dismiss", "बंद करा", "बंद करें"],
  trust: [
    "A photo supports review. The original reporter confirms or disputes completion.",
    "फोटो हा तपासणीचा पुरावा आहे. मूळ तक्रारदार काम मान्य करतात किंवा आक्षेप घेतात.",
    "फ़ोटो समीक्षा का साक्ष्य है। मूल शिकायतकर्ता काम स्वीकार करते हैं या आपत्ति दर्ज करते हैं।",
  ],
  signal: [
    "Optional, once per report. Feedback can request review. Only the reporter can accept completion.",
    "पर्यायी, एका तक्रारीसाठी एकदाच. अभिप्रायाने तपासणी होऊ शकते. फक्त तक्रारदार काम मान्य करू शकतात.",
    "वैकल्पिक, प्रति शिकायत एक बार। राय से समीक्षा हो सकती है। केवल शिकायतकर्ता काम स्वीकार कर सकते हैं।",
  ],
  activeSignal: ["Still active", "समस्या कायम आहे", "समस्या जारी है"],
  fixedSignal: ["Appears fixed", "सुटल्याचे दिसते", "ठीक लगती है"],
  flag: [
    "Participant requested review",
    "सहभागीने तपासणी मागितली",
    "सहभागी ने समीक्षा माँगी",
  ],
  hypothesis: [
    "Possible common cause · unverified",
    "समान कारणाची शक्यता · अपुष्ट",
    "साझा कारण संभव · अपुष्ट",
  ],
  similarity: ["Text similarity", "मजकूर साम्य", "पाठ समानता"],
  approveGroup: ["Confirm group", "गट मान्य करा", "समूह की पुष्टि करें"],
  simulated: ["Simulated", "अनुकरण", "सिमुलेशन"],
  override: ["Human override", "मानवी बदल", "मानवीय बदलाव"],
  aiSystem: ["AI system", "एआय प्रणाली", "एआई प्रणाली"],
  modelLabel: ["Model / rules", "मॉडेल / नियम", "मॉडल / नियम"],
  policyLabel: ["Policy", "धोरण", "नीति"],
  runLabel: ["Run ID", "रन आयडी", "रन आईडी"],
  checksLabel: ["Checks", "तपासण्या", "जाँच"],
  workOrderLabel: ["Work order", "कार्यादेश", "कार्य आदेश"],
  confidenceLabel: ["Confidence", "विश्वास पातळी", "विश्वास स्तर"],
  evidenceLabel: ["Evidence", "पुरावा", "साक्ष्य"],

  low: ["Low", "कमी", "कम"],
  watch: ["Watch", "लक्ष ठेवा", "नज़र रखें"],
  high: ["Due soon", "मुदत जवळ", "समय कम"],
  unknown: ["Insufficient reports", "अपुरे अहवाल", "रिपोर्ट कम हैं"],
  rising: ["Rising", "वाढत आहे", "बढ़ रही हैं"],
  falling: ["Falling", "घटत आहे", "घट रही हैं"],
  steady: ["Steady", "स्थिर", "स्थिर"],
  report: ["report", "तक्रार", "शिकायत"],
  photo: ["Photo", "फोटो", "फ़ोटो"],
  voice: ["Voice", "आवाज", "आवाज़"],
  tryMfa: ["Try staff MFA", "कर्मचारी MFA वापरून पहा", "कर्मचारी MFA आज़माएँ"],
  staffDemo: ["Staff MFA demo", "कर्मचारी MFA प्रात्यक्षिक", "कर्मचारी MFA डेमो"],
  staffDemoHelp: [
    "Sign in with the demo staff password. Next, enter the simulated six-digit OTP. Citizen accounts skip this step.",
    "कर्मचारी डेमो पासवर्डने प्रवेश करा. नंतर सहा अंकी डेमो ओटीपी भरा. नागरिकांसाठी ओटीपी आवश्यक नाही.",
    "कर्मचारी डेमो पासवर्ड से लॉगिन करें। फिर छह अंकों का डेमो ओटीपी भरें। नागरिकों के लिए ओटीपी आवश्यक नहीं है।",
  ],
  otpTitle: [
    "Verify staff sign-in",
    "कर्मचारी प्रवेश तपासा",
    "कर्मचारी लॉगिन सत्यापित करें",
  ],
  otpDemo: [
    "Demo OTP (simulated)",
    "डेमो ओटीपी (प्रात्यक्षिक)",
    "डेमो ओटीपी (सिम्युलेटेड)",
  ],
  otpHelp: [
    "Enter the six-digit code from the demo organizer within five minutes. No message will be sent.",
    "डेमो आयोजकांचा सहा अंकी कोड पाच मिनिटांत भरा. संदेश पाठवला जाणार नाही.",
    "डेमो आयोजक का छह अंकों का कोड पाँच मिनट में भरें। कोई संदेश नहीं भेजा जाएगा।",
  ],
  otpLabel: ["Six-digit code", "सहा अंकी कोड", "छह अंकों का कोड"],
  otpVerify: ["Verify and sign in", "पडताळून प्रवेश करा", "सत्यापित करके लॉगिन करें"],
  otpInvalid: [
    "Incorrect code. Try again.",
    "चुकीचा कोड. पुन्हा प्रयत्न करा.",
    "गलत कोड। फिर कोशिश करें।",
  ],
  otpRestart: [
    "This verification has ended. Sign in again.",
    "पडताळणी संपली. पुन्हा प्रवेश करा.",
    "सत्यापन समाप्त हो गया। फिर लॉगिन करें।",
  ],
  otpUnavailable: [
    "Staff verification is unavailable. Contact the demo organizer.",
    "पडताळणी उपलब्ध नाही. डेमो आयोजकांशी संपर्क साधा.",
    "सत्यापन उपलब्ध नहीं है। डेमो आयोजक से संपर्क करें।",
  ],
  loginLimit: [
    "Too many attempts. Wait a minute and try again.",
    "खूप प्रयत्न झाले. एक मिनिट थांबून पुन्हा प्रयत्न करा.",
    "बहुत अधिक प्रयास। एक मिनट बाद फिर कोशिश करें।",
  ],
  authError: [
    "Check the account name and password.",
    "खाते आणि पासवर्ड तपासा.",
    "खाता और पासवर्ड जाँचें।",
  ],
  taken: [
    "This username is unavailable. Try another.",
    "दुसरे खाते नाव निवडा.",
    "कोई दूसरा नाम चुनें।",
  ],
  private: [
    "Timeline unavailable or private",
    "तक्रार खाजगी आहे किंवा उपलब्ध नाही",
    "शिकायत निजी है या उपलब्ध नहीं है",
  ],
  format: [
    "Enter CR- followed by 16 letters (A–F) or digits.",
    "CR- नंतर १६ अक्षरे (A–F) किंवा अंक लिहा.",
    "CR- के बाद १६ अक्षर (A–F) या अंक लिखें।",
  ],

  create: ["Create citizen account", "नागरिक खाते तयार करा", "नागरिक खाता बनाएँ"],
  submit: ["Create account", "खाते तयार करा", "खाता बनाएँ"],
  back: ["Back to sign in", "प्रवेशावर परत जा", "साइन इन पर वापस जाएँ"],
  repeat: ["Repeat password", "पासवर्ड पुन्हा लिहा", "पासवर्ड दोबारा लिखें"],
  help: [
    "Use 3–48 lowercase letters, digits, _ or - starting with a letter. Use at least 12 characters for your password.",
    "खात्यासाठी ३–४८ लहान इंग्रजी अक्षरे, अंक, _ किंवा - वापरा. सुरुवात अक्षराने करा. पासवर्ड किमान १२ अक्षरांचा असावा.",
    "खाते के लिए ३–४८ छोटे अंग्रेज़ी अक्षर, अंक, _ या - इस्तेमाल करें। अक्षर से शुरू करें। पासवर्ड कम से कम १२ अक्षरों का हो।",
  ],
  mismatch: ["Passwords do not match", "पासवर्ड जुळत नाहीत", "पासवर्ड मेल नहीं खाते"],
  track: ["Track a public case", "सार्वजनिक तक्रार तपासा", "सार्वजनिक शिकायत देखें"],
  reference: ["Case reference", "तक्रार क्रमांक", "शिकायत संख्या"],
  following: ["Following", "पाठपुरावा", "फ़ॉलो कर रहे हैं"],
  timeline: ["Case timeline", "तक्रारीचा प्रवास", "शिकायत का क्रम"],
  audit: ["Audit reference", "लेखापरीक्षण क्रमांक", "ऑडिट संदर्भ"],
  due: ["Service deadline", "सेवेची अंतिम मुदत", "सेवा की समय सीमा"],
  overdue: ["Overdue", "मुदत संपली", "समय सीमा पार"],
  before: ["Before", "पूर्वी", "पहले"],
  after: ["After", "नंतर", "बाद में"],
  absent: ["No original photo", "मूळ फोटो नाही", "मूल फ़ोटो उपलब्ध नहीं"],
  loading: ["Loading evidence…", "पुरावे लोड होत आहेत…", "सबूत लोड हो रहे हैं…"],
  failed: ["Could not load evidence", "पुरावे मिळाले नाहीत", "सबूत नहीं मिले"],
  proof: [
    "Check the work before accepting. If the issue continues, reopen the case.",
    "स्वीकारण्यापूर्वी काम तपासा. समस्या कायम असल्यास तक्रार पुन्हा उघडा.",
    "स्वीकार करने से पहले काम जाँचें। समस्या बनी है तो शिकायत फिर खोलें।",
  ],
  reopen: [
    "Reopen this case and notify the reviewing team?",
    "तक्रार पुन्हा उघडून तपासणी पथकाला कळवायचे का?",
    "शिकायत फिर खोलकर समीक्षा टीम को सूचित करें?",
  ],
  similar: [
    "Similar report nearby",
    "जवळची सारखी तक्रार",
    "आसपास ऐसी ही शिकायत",
  ],
  reports: ["reports", "तक्रारी", "शिकायतें"],
  join: ["Join this complaint", "या तक्रारीत सहभागी व्हा", "इस शिकायत से जुड़ें"],
  follow: [
    "Follow the same incident without sharing your evidence.",
    "तुमचे पुरावे न देता याच घटनेचा पाठपुरावा करा.",
    "अपने सबूत साझा किए बिना इसी घटना की स्थिति देखें।",
  ],
  service: ["Find a service", "सेवा शोधा", "सेवा खोजें"],
  queue: ["Review queue", "तपासणीसाठी तक्रारी", "समीक्षा सूची"],
  query: [
    "Search by reference, area or issue",
    "क्रमांक, भाग किंवा समस्या शोधा",
    "संख्या, क्षेत्र या समस्या खोजें",
  ],
  all: ["All", "सर्व", "सभी"],
  working: ["In progress", "काम सुरू", "कार्य जारी"],
  open: ["Submitted", "सादर केले", "दर्ज हुई"],
  assigned: ["Assigned", "विभागाकडे पाठवले", "विभाग को भेजी"],
  inReview: ["Review queue", "तपासणीसाठी", "समीक्षा के लिए"],
  approximate: ["Approximate area", "अंदाजे ठिकाण", "अनुमानित स्थान"],
  scopedReports: [
    "Reports visible to you",
    "तुम्हाला दिसणाऱ्या तक्रारी",
    "आपको दिखने वाली शिकायतें",
  ],
  photoDraft: ["Photo report", "फोटोसह तक्रार", "फ़ोटो वाली शिकायत"],
  photoLimit: [
    "Photo analysis limit reached. Attach privately and describe the problem.",
    "फोटो विश्लेषणाची मर्यादा संपली. फोटो खाजगीरित्या जोडा आणि समस्या सांगा.",
    "फ़ोटो विश्लेषण की सीमा पूरी हुई। निजी रूप से फ़ोटो जोड़ें और समस्या बताएँ।",
  ],
  waiting: ["Awaiting confirmation", "पुष्टीची प्रतीक्षा", "पुष्टि बाकी"],
  closed: ["Closed", "बंद", "बंद"],
  none: ["No matching cases", "जुळणारी तक्रार नाही", "कोई मिलती शिकायत नहीं"],
  start: ["Start review", "तपासणी सुरू करा", "समीक्षा शुरू करें"],
  priority: ["Priority", "प्राधान्य", "प्राथमिकता"],
  pending: ["Pending", "प्रलंबित", "लंबित"],
  message: [
    "Describe a problem and its location…",
    "समस्या आणि ठिकाण सांगा…",
    "समस्या और स्थान बताएँ…",
  ],
  online: ["Online", "ऑनलाइन", "ऑनलाइन"],
  local: ["Memory only", "तात्पुरती साठवण", "अस्थायी संग्रह"],
  secure: ["Encrypted cache", "कूटबद्ध संचय", "एन्क्रिप्टेड संग्रह"],
  demo: [
    "Demo · Check details before submitting",
    "डेमो · पाठवण्यापूर्वी तपासा",
    "डेमो · भेजने से पहले जाँचें",
  ],
  radar: ["Breach radar", "मुदत जोखीम", "समय सीमा का जोखिम"],
  smart: ["Smart report", "स्मार्ट तक्रार", "स्मार्ट शिकायत"],
  syncConflict: [
    "Draft changed elsewhere. Review before syncing.",
    "मसुदा इतरत्र बदलला आहे. समक्रमणापूर्वी तपासा.",
    "मसौदा कहीं और बदला गया है। सिंक करने से पहले जाँचें।",
  ],
  syncFailed: ["Could not sync", "समक्रमण झाले नाही", "सिंक नहीं हो सका"],
  syncing: ["Syncing…", "समक्रमण सुरू आहे…", "सिंक हो रहा है…"],
  conversation: ["Conversation history", "संवादाचा इतिहास", "बातचीत का इतिहास"],
  you: ["You", "तुम्ही", "आप"],
  officerName: ["Officer", "अधिकारी", "अधिकारी"],
  draftSaved: ["Draft saved", "मसुदा जतन केला", "मसौदा सहेजा गया"],
  caseSubmitted: ["Complaint submitted", "तक्रार दाखल केली", "शिकायत दर्ज हुई"],
  traceId: ["Trace ID", "ट्रेस आयडी", "ट्रेस आईडी"],
  receiptId: ["Receipt ID", "पावती क्रमांक", "रसीद संख्या"],
  activity: ["Technical details", "तांत्रिक तपशील", "तकनीकी विवरण"],
} as const;
export const journey = (lang: Locale, key: keyof typeof phrases) =>
  phrases[key][lang === "mr" ? 1 : lang === "hi" ? 2 : 0];
const progress: Record<string, [string, string]> = {
  "Evidence received for review": [
    "तपासणीसाठी पुरावा मिळाला",
    "समीक्षा के लिए साक्ष्य मिला",
  ],
  "Officer review requested": [
    "अधिकाऱ्यांच्या तपासणीची विनंती केली",
    "अधिकारी से समीक्षा का अनुरोध किया गया",
  ],
  "Digital receipt issued": ["डिजिटल पावती दिली", "डिजिटल रसीद जारी हुई"],
  "Simulated acknowledgement": ["अनुकरणातील पोच", "सिम्युलेटेड पावती"],
  "Simulated routing entry": ["अनुकरणातील नोंद", "सिम्युलेटेड रूटिंग प्रविष्टि"],
  "Closure alert": ["तक्रार बंद करण्याची सूचना", "शिकायत बंद करने की सूचना"],
  Submitted: ["सादर केले", "दर्ज हुई"],
  Triaged: ["तपासले", "जाँच हुई"],
  Assigned: ["विभागाकडे पाठवले", "विभाग को भेजी"],
  "Manual review": ["अधिकाऱ्यांकडे तपासणीसाठी", "अधिकारी की समीक्षा"],
  "Department transfer": ["विभाग बदल", "विभाग परिवर्तन"],
  "Work started": ["काम सुरू", "कार्य शुरू"],
  "Work order": ["अनुकरणातील कार्यादेश", "सिम्युलेटेड कार्य आदेश"],
  "Photo submitted for review": [
    "तपासणीसाठी फोटो सादर केला",
    "समीक्षा के लिए फ़ोटो जमा हुई",
  ],
  "Reporter disputed completion": [
    "तक्रारदाराने आक्षेप घेतला",
    "शिकायतकर्ता ने आपत्ति की",
  ],
  "Missing proof": ["पुरावा नाही", "साक्ष्य नहीं मिला"],
  "Simulated receipt verified": [
    "अनुकरणातील पावती तपासली",
    "सिम्युलेटेड रसीद की जाँच हुई",
  ],
  "Incident link approved": ["घटनेशी जोडण्यास मंजुरी", "घटना से जोड़ने की अनुमति मिली"],
  "Due within four hours": [
    "चार तासांत मुदत संपेल",
    "चार घंटे में समय सीमा समाप्त होगी",
  ],
  "SLA target": ["सेवेची मुदत", "सेवा की समय सीमा"],
  "Estimated completion": ["काम पूर्ण होण्याचा अंदाज", "पूरा होने का अनुमान"],
  "Awaiting citizen confirmation": [
    "नागरिकाच्या पुष्टीची प्रतीक्षा",
    "नागरिक की पुष्टि बाकी है",
  ],
  "Incomplete repair verified": ["अपूर्ण दुरुस्तीची पुष्टी", "अधूरी मरम्मत सत्यापित"],
  "Citizen confirmed": ["नागरिकाने पुष्टी केली", "नागरिक ने पुष्टि की"],
  Reopened: ["पुन्हा उघडले", "दोबारा खुली"],
  "Department head queue": ["विभागप्रमुखांना सूचना", "विभाग प्रमुख को सूचना"],
  "District administration queue": [
    "जिल्हा प्रशासनाला सूचना",
    "जिला प्रशासन को सूचना",
  ],
  "Administrative review required": [
    "प्रशासकीय तपासणी आवश्यक",
    "प्रशासनिक समीक्षा आवश्यक",
  ],
  "Revised completion estimate": ["सुधारित अंदाजित वेळ", "संशोधित अनुमानित समय"],
  "Administrative review recorded": [
    "प्रशासकीय तपासणी नोंदवली",
    "प्रशासनिक समीक्षा दर्ज हुई",
  ],
  district: ["जिल्हा प्रशासन", "जिला प्रशासन"],
  "SLA overdue": ["मुदत संपली", "समय सीमा पार"],
  citizen: ["नागरिक", "नागरिक"],
  officer: ["अधिकारी", "अधिकारी"],
  system: ["प्रणाली", "प्रणाली"],
  supervisor: ["पर्यवेक्षक", "पर्यवेक्षक"],
  reviewer: ["समीक्षक", "समीक्षक"],
};
export function milestone(lang: Locale, value: string) {
  return lang === "en"
    ? value === "Work order"
      ? "Simulated work order"
      : value
    : (progress[value]?.[lang === "mr" ? 0 : 1] ?? value);
}
export function localDate(lang: Locale, value: string) {
  return new Date(value).toLocaleString(lang + "-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const legend = (
  Object.keys(radarPalette) as (keyof typeof radarPalette)[]
).map((key) => ({ key, color: radarPalette[key] }));
export function radarText(c: Client, zone: string, lang: Locale) {
  const r = rankedRisk(c.regions, zone);
  if (!r) return journey(lang, "unknown");
  const label = c.catalog?.items.find(
    (i) => i.code === r.category && i.zone === r.zone,
  )?.label;
  const trend =
    r.trend === "rising" || r.trend === "falling" || r.trend === "steady"
      ? journey(lang, r.trend)
      : r.trend;
  return [
    talukaName(r.zone, lang),
    label || r.category,
    r.department,
    journey(lang, r.level),
    trend,
    localDate(lang, r.target),
  ].join(" · ");
}
export function signInError(lang: Locale, message: string) {
  if (message === "MFA restart") return journey(lang, "otpRestart");
  if (message === "Incorrect demo code") return journey(lang, "otpInvalid");
  if (message === "MFA unavailable") return journey(lang, "otpUnavailable");
  if (message === "Login throttled") return journey(lang, "loginLimit");
  if (message === "Account unavailable") return journey(lang, "taken");
  if (message === "Check your username and password")
    return journey(lang, "help");
  if (message === "not allowed" || message === "invalid input")
    return journey(lang, "authError");
  return message;
}
export function referenceError(lang: Locale, value: string, error: string) {
  if (value && !/^CR-[A-F0-9]{16}$/.test(value)) return journey(lang, "format");
  return error ? journey(lang, "private") : "";
}

export function reviewNotes(r: Ticket, lang: Locale) {
  const d = r.duplicate;
  const lines: string[] = [];
  if (d) {
    lines.push(
      "Civic Pulse · " +
        (d.service ?? r.category) +
        " · " +
        talukaName(d.zone ?? r.zone, lang),
      [
        ...new Set([d.anchor, ...(d.related ?? []), r.ref].filter(Boolean)),
      ].join(" · "),
      [d.anchor_at, d.reported_at]
        .map((x) => (x ? localDate(lang, x) : ""))
        .join(" → "),
      d.similarity === undefined
        ? ""
        : journey(lang, "similarity") +
            " " +
            Math.round(d.similarity * 100) +
            "%",
      journey(lang, "hypothesis"),
    );
  }
  if (r.community_review && r.community_review === r.episode)
    lines.push("Civic Proof Circle · " + journey(lang, "flag"));
  if (r.circle)
    lines.push(
      journey(lang, "activeSignal") +
        " · " +
        r.circle.active +
        " / " +
        r.circle.total,
    );
  return lines.filter(Boolean).join("\n");
}
const decisionNames: Record<string, string> = {
  "department transfer": "Department transfer",
  HUMAN_REVIEW: "Manual review",
  IN_PROGRESS: "Work started",
  RESOLVED: "Awaiting citizen confirmation",
  eta: "SLA target",
  officer_eta: "Estimated completion",
  mock_ack: "Simulated acknowledgement",
  pre_breach: "Due within four hours",
  breach: "SLA overdue",
  delay_update: "Revised completion estimate",
  department_escalation: "Department head queue",
  district_escalation: "District administration queue",
  mandatory_review: "Administrative review required",
  admin_review: "Administrative review recorded",
};

export function passportView(e: PassportEntry, lang: Locale) {
  function label(value: string) {
    if (value === "work_order") return journey(lang, "workOrderLabel");
    const name = Object.hasOwn(decisionNames, value)
      ? decisionNames[value]
      : /^[a-zA-Z_ ]+$/.test(value) &&
          (value === value.toUpperCase() || value === value.toLowerCase())
        ? value.charAt(0).toUpperCase() +
          value.slice(1).replaceAll("_", " ").toLowerCase()
        : value;
    return milestone(lang, name);
  }
  const title = label(e.reason);
  const outcome = e.outcome && label(e.outcome);
  const rationale = e.rationale?.trim();
  const fields: [string, string][] = [];
  function add(key: string, value?: string | null) {
    if (value) fields.push([key, value]);
  }
  add(
    journey(lang, "modelLabel"),
    [e.model, e.phraser, e.synthesis_model].filter(Boolean).join(" · "),
  );
  add(journey(lang, "confidenceLabel"), String(e.confidence ?? "N/A"));
  add(
    journey(lang, "checksLabel"),
    Object.entries(e.branches)
      .map(([name, ok]) => name + (ok ? " ✓" : " ×"))
      .join(" · "),
  );
  add(
    journey(lang, "evidenceLabel"),
    [...new Set(e.evidence)].filter((id) => id !== e.receipt).join(", "),
  );
  add(journey(lang, "receiptId"), e.receipt);
  add(journey(lang, "traceId"), e.trace);
  add(journey(lang, "runLabel"), e.run);
  add(journey(lang, "policyLabel"), e.policy);
  add("SHA-256", e.checksum);
  return {
    title,
    outcome: outcome !== title ? outcome : "",
    rationale:
      rationale && ![title, outcome].includes(label(rationale))
        ? rationale
        : "",
    actor:
      e.actor === "AI_SYSTEM"
        ? journey(lang, "aiSystem")
        : milestone(lang, e.actor),
    flags: [
      e.override ? journey(lang, "override") : "",
      e.simulated ? journey(lang, "simulated") : "",
    ].filter(Boolean),
    fields,
  };
}

export function delayText(lang: Locale, r: Ticket) {
  const alert = r.sla;
  if (!alert) return [];
  const heading =
    alert.recipient === "reviewer" && alert.step !== "pre_breach"
      ? "protectedDelay"
      : alert.step;
  return [
    journey(lang, heading),
    alert.reason &&
      journey(lang, "delayReason") + " · " + journey(lang, alert.reason),
    alert.target &&
      journey(lang, "delay_update") + " · " + localDate(lang, alert.target),
    alert.needs_update && journey(lang, "awaitingDelay"),
    alert.needs_review && journey(lang, "awaitingReview"),
    alert.step === "mandatory_review" &&
      !alert.needs_review &&
      journey(lang, "admin_review"),
    journey(lang, "queueOnly"),
  ].filter((line): line is string => !!line);
}
