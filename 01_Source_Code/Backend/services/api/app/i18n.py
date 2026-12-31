"""Per-message language detection and grounded EN/MR/HI chatbot replies.

Every bot string is a template in this module; facts are always filled from
database state, never invented. Clients use the same `lang` code for TTS.
"""

import re

LANGS = ("en", "mr", "hi")

# Devanagari markers chosen to be distinctive per language. Shared words
# (समस्या, प्रकार, विभाग, अधिकारी, लोक) are deliberately left out of both sets.
_MR_DEV = re.compile(
    r"पाणी|नाही|आहे|आहेत|आहोत|माझ|आमच्या|पावती|करा|करत|झाल|होत|येत|नको|"
    r"पाहिजे|किती|कोणता|कोणती|कुठे|तक्रार|घटनाक्रम|धोरण|काय|मध्ये|जवळ|सुरू|दुरुस्त|"
    r"खड्डे|रस्त|उजेड|कचरा|गटार|परिसर|स्थिती|मदत|तातडीचे|लोकांना|मिळाले|"
    r"पुष्टी|तपासा|कधी|कसे|कशी|रडार|धोका|जोखीम|सहभागी|सारख|पुरावा|आक्षेप|नोंदव"
)
_HI_DEV = re.compile(
    r"में|नीति|सबूत|प्रमाण|समयरेखा|है|हैं|नहीं|हुआ|हुई|हुए|करें|करो|किया|गया|गई|रहा|रही|रहे|चाहिए|"
    r"कितना|कितनी|कितने|कौन|कहाँ|शिकायत|सड़क|गड्ढा|बिजली|कूड़ा|नाला|इलाका|"
    r"स्थिति|क्या|क्यों|कैसे|कब|होगा|समाधान|जाँच|पुष्टि|दर्ज|तुरंत|"
    r"समय|सीमा|जोखिम|जुड़|जोड़|शामिल|सहमति"
)
# Romanised code-mixed hints.
_MR_ROMAN = re.compile(
    r"\b(?:ahe|aahe|ahet|madhe|madhye|yete|kiti|kuthe|majha|mazha|"
    r"amchya|pahije|nako|durust|rasta|khadda|porisar|parisar|sahbhagi|"
    r"purava|doka|dhoka)\b",
    re.I,
)
_HI_ROMAN = re.compile(
    r"\b(?:hai|hain|nahin|nahi|karo|karen|kijiye|chahiye|kitna|kitne|kaun|"
    r"kahan|shikayat|sadak|gaddha|bijli|kachra|naali|nala|ilaka|samay|seema|"
    r"madad|samadhan|kya|kyun|kaise|kab|mein|raha|rahi|rahe|pani|paani|"
    r"jaldi|jankari|purava)\b",
    re.I,
)
_DEVANAGARI = re.compile(r"[\u0904-\u0939\u0958-\u0961]")


def detect_lang(text: str | None, fallback: str = "en", hint: str | None = None) -> str:
    """Pick mr/hi/en from the message text.

    Clear script/code-mix markers win; otherwise an explicit voice/STT `hint`
    applies to neutral text before the conversation fallback.
    """
    if fallback not in LANGS:
        fallback = "en"
    if hint not in LANGS:
        hint = None
    if not text or not text.strip():
        return hint or fallback
    text = re.sub(r"CR-[0-9a-f]{16}", " ", text, flags=re.I)
    text = re.sub(r"\[[A-Z]+_\d+\]", " ", text)
    if _DEVANAGARI.search(text):
        mr = len(_MR_DEV.findall(text))
        hi = len(_HI_DEV.findall(text))
        if mr > hi:
            return "mr"
        if hi > mr:
            return "hi"
        # Script alone is ambiguous: prefer the voice hint, then conversation lang.
        if hint:
            return hint
        return fallback if fallback in ("mr", "hi") else "hi"
    mr = len(_MR_ROMAN.findall(text))
    hi = len(_HI_ROMAN.findall(text))
    if re.search(r"\byet\s+nahi\b", text, re.I):
        return "mr"
    if mr:
        mr += 1  # distinctive Marathi roman forms outweigh generic "nahi"
    if mr > hi:
        return "mr"
    if hi > mr:
        return "hi"
    if re.search(r"[A-Za-z]{2,}", text):
        return "en"
    return hint or fallback


CATEGORY_LABELS: dict[str, dict[str, str]] = {
    "C001": {
        "en": "Potholes / damaged roads",
        "mr": "खड्डे / खराब रस्ते",
        "hi": "गड्ढे / खराब सड़कें",
    },
    "C002": {
        "en": "Footpath / sidewalk damage",
        "mr": "पदपथ / फूटपाथ खराब",
        "hi": "फुटपाथ / साइडवॉक क्षतिग्रस्त",
    },
    "C003": {
        "en": "Pipeline leakage",
        "mr": "पाइपलाइन गळती",
        "hi": "पाइपलाइन रिसाव",
    },
    "C004": {
        "en": "Irregular water supply",
        "mr": "अनियमित पाणीपुरवठा",
        "hi": "अनियमित जल आपूर्ति",
    },
    "C005": {
        "en": "Water quality concern",
        "mr": "पाण्याची गुणवत्ता तक्रार",
        "hi": "पानी की गुणवत्ता संबंधी शिकायत",
    },
    "C006": {
        "en": "Missed waste collection",
        "mr": "कचरा संकलन चुकले",
        "hi": "कचरा संग्रहण छूट गया",
    },
    "C007": {
        "en": "Open dumping / litter",
        "mr": "उघड्यावर कचरा टाकणे",
        "hi": "खुले में कचरा फेंकना",
    },
    "C008": {
        "en": "Blocked drainage",
        "mr": "गटार अडलेले",
        "hi": "नाली अवरुद्ध",
    },
    "C009": {
        "en": "Streetlight not working",
        "mr": "पथदिवे बंद",
        "hi": "स्ट्रीट लाइट बंद",
    },
    "C010": {
        "en": "Exposed wire / electrical hazard",
        "mr": "उघड्या तारा / विद्युत धोका",
        "hi": "खुली तारें / बिजली का खतरा",
    },
    "C011": {
        "en": "Public health centre facility issue",
        "mr": "आरोग्य केंद्र सुविधा तक्रार",
        "hi": "सार्वजनिक स्वास्थ्य केंद्र सुविधा समस्या",
    },
    "C012": {
        "en": "Unsafe public sanitation condition",
        "mr": "अस्वच्छ सार्वजनिक स्वच्छता",
        "hi": "असुरक्षित सार्वजनिक स्वच्छता स्थिति",
    },
    "C013": {
        "en": "Delayed certificate / record service",
        "mr": "प्रमाणपत्र / नोंद सेवा उशिरा",
        "hi": "प्रमाणपत्र / रिकॉर्ड सेवा में देरी",
    },
    "C014": {
        "en": "Land record correction request",
        "mr": "जमीन नोंद दुरुस्ती विनंती",
        "hi": "भूमि रिकॉर्ड सुधार अनुरोध",
    },
    "C015": {
        "en": "Gram panchayat service issue",
        "mr": "ग्रामपंचायत सेवा तक्रार",
        "hi": "ग्राम पंचायत सेवा समस्या",
    },
    "C016": {
        "en": "Public park / public space maintenance",
        "mr": "सार्वजनिक उद्यान / जागा देखभाल",
        "hi": "सार्वजनिक पार्क / स्थान रखरखाव",
    },
    "C017": {
        "en": "Women safety / harassment concern",
        "mr": "महिला सुरक्षा / छळ तक्रार",
        "hi": "महिला सुरक्षा / उत्पीड़न शिकायत",
    },
    "C018": {
        "en": "Child safety / protection concern",
        "mr": "बाल सुरक्षा तक्रार",
        "hi": "बाल सुरक्षा / संरक्षण शिकायत",
    },
    "C019": {
        "en": "Welfare scheme application delay",
        "mr": "कल्याण योजना अर्ज उशिरा",
        "hi": "कल्याण योजना आवेदन में देरी",
    },
    "C020": {
        "en": "Government school infrastructure issue",
        "mr": "सरकारी शाळा पायाभूत सुविधा",
        "hi": "सरकारी स्कूल बुनियादी ढांचा समस्या",
    },
    "C021": {
        "en": "Bus stop / public transport facility issue",
        "mr": "बसथांबा / सार्वजनिक वाहतूक सुविधा",
        "hi": "बस स्टॉप / सार्वजनिक परिवहन सुविधा समस्या",
    },
    "C022": {
        "en": "Agricultural extension service request",
        "mr": "कृषी विस्तार सेवा विनंती",
        "hi": "कृषि विस्तार सेवा अनुरोध",
    },
    "C023": {
        "en": "Irrigation support / canal maintenance",
        "mr": "सिंचन मदत / कालवा देखभाल",
        "hi": "सिंचाई सहायता / नहर रखरखाव",
    },
    "C024": {
        "en": "Veterinary service access issue",
        "mr": "पशुवैद्यकीय सेवा तक्रार",
        "hi": "पशु चिकित्सा सेवा समस्या",
    },
    "C025": {
        "en": "Ration shop service grievance",
        "mr": "धान्य दुकान सेवा तक्रार",
        "hi": "राशन दुकान सेवा शिकायत",
    },
    "C026": {
        "en": "Threat / immediate public safety concern",
        "mr": "धमकी / तात्काळ सार्वजनिक सुरक्षा",
        "hi": "धमकी / तत्काल सार्वजनिक सुरक्षा खतरा",
    },
    "C027": {
        "en": "Localised flooding / storm damage",
        "mr": "स्थानिक पूर / वादळ नुकसान",
        "hi": "स्थानीय बाढ़ / तूफान क्षति",
    },
    "C028": {
        "en": "Complaint routed to wrong department",
        "mr": "तक्रार चुकीच्या विभागाकडे",
        "hi": "शिकायत गलत विभाग को भेजी गई",
    },
    "C029": {
        "en": "Repeated unresolved civic issue",
        "mr": "वारंवार न सुटलेली नागरी समस्या",
        "hi": "बार-बार हल न हुई नागरिक समस्या",
    },
    "C030": {
        "en": "Confidential medical-service access concern",
        "mr": "गोपनीय वैद्यकीय सेवा प्रवेश तक्रार",
        "hi": "गोपनीय चिकित्सा सेवा पहुँच शिकायत",
    },
}


def category_label(code: str, lang: str = "en", fallback: str = "") -> str:
    row = CATEGORY_LABELS.get(code or "")
    if row:
        return row.get(lang) or row["en"]
    return fallback or code


def category_variants(code: str, fallback: str = "") -> set[str]:
    row = CATEGORY_LABELS.get(code or "")
    values = {fallback} if fallback else set()
    if row:
        values.update(row.values())
    return {v for v in values if v}


STATE_LABELS = {
    "SUBMITTED": ("Submitted", "सादर केले", "दर्ज हुई"),
    "TRIAGED": ("Triaged", "तपासले", "जाँच हुई"),
    "ASSIGNED": ("Assigned", "विभागाकडे पाठवले", "विभाग को भेजी"),
    "HUMAN_REVIEW": (
        "Manual review",
        "अधिकाऱ्यांकडे तपासणीसाठी",
        "अधिकारी की समीक्षा",
    ),
    "IN_PROGRESS": ("In progress", "काम सुरू", "कार्य जारी"),
    "RESOLVED": (
        "Awaiting citizen confirmation",
        "नागरिकाच्या पुष्टीची प्रतीक्षा",
        "नागरिक की पुष्टि बाकी है",
    ),
    "CLOSED": ("Closed", "बंद", "बंद"),
    "REOPENED": ("Reopened", "पुन्हा उघडले", "दोबारा खुली"),
}

LEVEL_LABELS = {
    "overdue": ("Overdue", "मुदत संपली", "समय सीमा पार"),
    "high": ("Due soon", "मुदत जवळ", "समय कम"),
    "watch": ("Watch", "लक्ष ठेवा", "नज़र रखें"),
    "low": ("Low", "कमी", "कम"),
}


def _pick(row: tuple[str, str, str], lang: str) -> str:
    return row[0 if lang == "en" else 1 if lang == "mr" else 2]


def state_label(state: str, lang: str = "en") -> str:
    return _pick(STATE_LABELS.get(state, (state, state, state)), lang)


def level_label(level: str, lang: str = "en") -> str:
    return _pick(LEVEL_LABELS.get(level, (level, level, level)), lang)


# The model may select only a reviewed alternative for the current prompt.
ALTERNATIVES = {
    "ask_zone": ("Which area is affected?", "कृपया परिसर सांगा.", "कृपया इलाका बताएँ।"),
    "ask_category": (
        "Please select the issue type.",
        "कृपया समस्येचा प्रकार निवडा.",
        "कृपया समस्या का प्रकार चुनें।",
    ),
    "ask_urgency": (
        "How urgent is the issue?",
        "समस्या किती तातडीची आहे?",
        "समस्या कितनी ज़रूरी है?",
    ),
    "ask_affected": (
        "How many people does this affect?",
        "किती लोकांना त्रास होत आहे?",
        "कितने लोग प्रभावित हुए हैं?",
    ),
    "check_draft": (
        "Review the masked draft before confirming.",
        "पुष्टीआधी लपवलेली माहिती असलेला मसुदा तपासा.",
        "पुष्टि से पहले छिपी जानकारी वाला मसौदा जाँचें।",
    ),
}


def alternative(text, lang):
    for key, variants in ALTERNATIVES.items():
        if text in REPLIES[key].values():
            return _pick(variants, lang)
    return None


REPLIES: dict[str, dict[str, str]] = {
    "received": {
        "en": "Complaint {ref} received. Open the case card to track it.",
        "mr": "तक्रार {ref} मिळाली. प्रगती पाहण्यासाठी तक्रार कार्ड उघडा.",
        "hi": "शिकायत {ref} मिली। प्रगति देखने के लिए शिकायत कार्ड खोलें।",
    },
    "saved": {
        "en": "Draft saved. Confirm to submit.",
        "mr": "मसुदा जतन केला. पाठवण्यासाठी पुष्टी करा.",
        "hi": "मसौदा सहेजा गया। भेजने के लिए पुष्टि करें।",
    },
    "fallback": {
        "en": "Please describe the issue and the area.",
        "mr": "कृपया समस्या आणि परिसर सांगा.",
        "hi": "कृपया समस्या और इलाका बताएँ।",
    },
    "ask_category": {
        "en": "Choose a category.",
        "mr": "प्रकार निवडा.",
        "hi": "श्रेणी चुनें।",
    },
    "ask_zone": {
        "en": "Which area?",
        "mr": "कोणता परिसर?",
        "hi": "कौन सा इलाका?",
    },
    "ask_urgency": {
        "en": "How urgent is it?",
        "mr": "किती तातडीचे आहे?",
        "hi": "कितना ज़रूरी है?",
    },
    "ask_affected": {
        "en": "How many people are affected?",
        "mr": "किती लोक प्रभावित आहेत?",
        "hi": "कितने लोग प्रभावित हैं?",
    },
    "ask_zone_news": {
        "en": "Which area should I check local news and updates for?",
        "mr": "स्थानिक बातम्या आणि अद्यतने कोणत्या परिसरासाठी पाहू?",
        "hi": "स्थानीय समाचार और अपडेट किस क्षेत्र के लिए देखूँ?",
    },
    "ask_zone_issues": {
        "en": "Which area should I check issues reported by people for?",
        "mr": "लोकांनी नोंदवलेल्या समस्या कोणत्या परिसरासाठी पाहू?",
        "hi": "लोगों द्वारा दर्ज समस्याएँ किस क्षेत्र के लिए देखूँ?",
    },
    "help_menu": {
        "en": 'I can help with 4 things:\n• Local news & updates — e.g. "Mahur news"\n• Issues reported by people — e.g. "Issues in Nanded"\n• Area status — e.g. "Kinwat status"\n• Report a problem — describe the issue, or upload a photo / drop a pin.',
        "mr": 'मी ४ गोष्टींमध्ये मदत करू शकतो:\n• स्थानिक बातम्या व अद्यतने — उदा. "महूर बातम्या"\n• लोकांनी नोंदवलेल्या समस्या — उदा. "नांदेड लोकांच्या तक्रारी"\n• परिसर स्थिती — उदा. "किनवट स्थिती"\n• तक्रार नोंदवा — समस्या लिहा, किंवा फोटो अपलोड करा / पिन ठेवा.',
        "hi": 'मैं 4 कामों में मदद कर सकता हूँ:\n• स्थानीय समाचार व अपडेट — जैसे "महूर समाचार"\n• लोगों की शिकायतें — जैसे "नांदेड़ में लोगों की शिकायतें"\n• क्षेत्र की स्थिति — जैसे "किनवट स्थिति"\n• शिकायत दर्ज करें — समस्या लिखें, या फ़ोटो अपलोड करें / पिन लगाएँ।',
    },
    "report_start": {
        "en": "What happened, and where? Describe the problem or attach a photo.",
        "mr": "नेमकं काय झालं आणि कुठे? समस्या सांगा किंवा फोटो जोडा.",
        "hi": "क्या हुआ और कहाँ? समस्या बताएँ या फ़ोटो जोड़ें।",
    },
    "ask_description": {
        "en": "What happened there? Please describe the issue you want to report.",
        "mr": "तिथे नेमकं काय झालं? तुम्हाला कोणती समस्या नोंदवायची आहे?",
        "hi": "वहाँ क्या हुआ? आप किस समस्या की शिकायत करना चाहते हैं?",
    },
    "photo_unresolved": {
        "en": "Unresolved civic issue. I couldn't identify the issue from this photo. Please check the category.",
        "mr": "न सुटलेली नागरी समस्या. फोटोवरून समस्या ओळखता आली नाही. कृपया प्रकार तपासा.",
        "hi": "अनसुलझी नागरिक समस्या। फ़ोटो से समस्या पहचान नहीं सका। कृपया श्रेणी जाँचें।",
    },
    "photo_issue": {
        "en": "Photo attached. What problem does it show?",
        "mr": "फोटो जोडला आहे. त्यात कोणती समस्या दिसते?",
        "hi": "फ़ोटो जुड़ गई है। इसमें क्या समस्या दिख रही है?",
    },
    "photo_pin": {
        "en": "I placed the photo pin in {zone}. Please check the location.",
        "mr": "फोटोच्या स्थानानुसार {zone} येथे पिन ठेवली आहे. ठिकाण तपासा.",
        "hi": "फ़ोटो के स्थान के अनुसार {zone} में पिन लगाई है। जगह जाँच लें।",
    },
    "issues_zone_summary": {
        "en": "Public issues reported by people in {zone}: {summary}. Only aggregated non-sensitive groups (k>=3) and verified updates are shown. You can open the Area Map or describe your own issue to report it.",
        "mr": "{zone} मधील लोकांनी नोंदवलेल्या सार्वजनिक समस्या: {summary}. फक्त गोपनीय नसलेले समूह (किमान ३) आणि पडताळलेली अद्यतने दाखवली जातात. नकाशा उघडा किंवा तुमची समस्या लिहा.",
        "hi": "{zone} में लोगों द्वारा दर्ज सार्वजनिक समस्याएँ: {summary}. केवल गैर-संवेदनशील समूह (न्यूनतम 3) और सत्यापित अपडेट दिखाए जाते हैं। नक्शा खोलें या अपनी समस्या लिखें।",
    },
    "issues_none": {
        "en": "No public issue clusters (k>=3) or active verified updates in {zone} yet. Describe your issue to report it or check the Area Map.",
        "mr": "{zone} मध्ये अद्याप सार्वजनिक समस्या समूह (किमान ३) किंवा सक्रिय पडताळलेली अद्यतने नाहीत. तक्रार नोंदवण्यासाठी समस्या सांगा किंवा नकाशा पहा.",
        "hi": "{zone} में अभी कोई सार्वजनिक समस्या समूह (न्यूनतम 3) या सक्रिय सत्यापित अपडेट नहीं हैं। शिकायत दर्ज करने के लिए समस्या लिखें या नक्शा देखें।",
    },
    "issues_overview": {
        "en": "Areas with active public reports / updates right now: {summary}. Name an area for details, or describe a problem to report it.",
        "mr": "सध्या सक्रिय सार्वजनिक तक्रारी / अद्यतने असलेले परिसर: {summary}. तपशिलासाठी परिसराचे नाव सांगा, किंवा तक्रार नोंदवण्यासाठी समस्या लिहा.",
        "hi": "अभी सक्रिय सार्वजनिक रिपोर्ट / अपडेट वाले क्षेत्र: {summary}. विवरण के लिए क्षेत्र का नाम बताएँ, या शिकायत दर्ज करने के लिए समस्या लिखें।",
    },
    "issues_overview_none": {
        "en": "No public issue clusters (k>=3) or active advisories are open right now. Name an area to check or describe a problem to report it.",
        "mr": "सध्या कोणतेही सार्वजनिक समस्या समूह (किमान ३) किंवा सक्रिय सूचना खुल्या नाहीत. तपासण्यासाठी परिसराचे नाव सांगा किंवा समस्या नोंदवा.",
        "hi": "अभी कोई सार्वजनिक समस्या समूह (न्यूनतम 3) या सक्रिय सूचना खुली नहीं है। जाँचने के लिए क्षेत्र का नाम बताएँ या समस्या दर्ज करें।",
    },
    "append_hint": {
        "en": "You can append a short masked observation to the existing report or advisory, or keep filing a separate complaint.",
        "mr": "तुम्ही विद्यमान तक्रारीत किंवा सल्ल्यात लहान लपवलेली नोंद जोडू शकता, किंवा स्वतंत्र तक्रार दाखल करू शकता.",
        "hi": "आप मौजूदा शिकायत या सलाह में छोटी छिपी टिप्पणी जोड़ सकते हैं, या अलग शिकायत दर्ज कर सकते हैं।",
    },
    "choose_teams": {
        "en": "This report involves multiple departments. Which teams should receive it when you submit?",
        "mr": "या तक्रारीत अनेक विभागांचा समावेश आहे. तक्रार सादर केल्यावर ती कोणत्या विभागांना पाठवायची?",
        "hi": "यह शिकायत कई विभागों से जुड़ी है। दर्ज करने पर इसे किन विभागों को भेजें?",
    },
    "check_draft": {
        "en": "Check the masked draft before confirming.",
        "mr": "पुष्टी करण्यापूर्वी मसुदा तपासा.",
        "hi": "पुष्टि से पहले मसौदा जाँचें।",
    },
    "from_photo": {
        "en": "From your photo: {summary}",
        "mr": "तुमच्या फोटोनुसार: {summary}",
        "hi": "आपकी फ़ोटो के आधार पर: {summary}",
    },
    "from_photo_filled": {
        "en": "I filled the draft from your photo.",
        "mr": "तुमच्या फोटोवरून मसुदा भरला आहे.",
        "hi": "आपकी फ़ोटो से मसौदा भर दिया है।",
    },
    "case_status": {
        "en": "Case {ref}: {state} · {dept}. Service deadline: {deadline}. Open the case card for the full timeline.",
        "mr": "तक्रार {ref}: {state} · {dept}. सेवेची अंतिम मुदत: {deadline}. संपूर्ण प्रवासासाठी तक्रार कार्ड उघडा.",
        "hi": "शिकायत {ref}: {state} · {dept}. सेवा की समय सीमा: {deadline}. पूरा विवरण शिकायत कार्ड में देखें।",
    },
    "dispute_hint": {
        "en": "Open the case card and confirm the dispute there.",
        "mr": "तक्रार कार्ड उघडून आक्षेप तिथे निश्चित करा.",
        "hi": "शिकायत कार्ड खोलकर वहीं आपत्ति दर्ज करें।",
    },
    "join_hint": {
        "en": "{count} people reported a similar issue nearby. Open the join card to follow it.",
        "mr": "जवळच {count} लोकांनी सारखी तक्रार केली आहे. सहभागी होण्यासाठी जॉइन कार्ड उघडा.",
        "hi": "आसपास {count} लोगों ने ऐसी ही शिकायत दर्ज की है। जुड़ने के लिए जॉइन कार्ड खोलें।",
    },
    "join_hint_generic": {
        "en": "A similar open report is nearby. Open the join card to follow it without adding evidence.",
        "mr": "जवळच एक सारखी खुली तक्रार आहे. पुरावा न जोडता पाठपुरावा करण्यासाठी जॉइन कार्ड उघडा.",
        "hi": "आसपास ऐसी ही एक खुली शिकायत है। सबूत जोड़े बिना फ़ॉलो करने के लिए जॉइन कार्ड खोलें।",
    },
    "no_similar": {
        "en": "No similar open reports were found right now.",
        "mr": "सध्या जवळची सारखी खुली तक्रार सापडली नाही.",
        "hi": "अभी आसपास ऐसी कोई खुली शिकायत नहीं मिली।",
    },
    "proof_hint": {
        "en": "Open your case card to compare before/after photos. Confirm if fixed, or reopen if the issue continues.",
        "mr": "पूर्वीचा आणि नंतरचा फोटो तुलना करण्यासाठी तक्रार कार्ड उघडा. दुरुस्त झाले असेल तर पुष्टी करा, नाहीतर पुन्हा उघडा.",
        "hi": "पहले और बाद का फ़ोटो देखने के लिए शिकायत कार्ड खोलें। ठीक हुआ हो तो पुष्टि करें, वरना शिकायत फिर खोलें।",
    },
    "proof_hint_ref": {
        "en": "Case {ref}: open the case card to compare before/after photos. Confirm if fixed, or reopen if the issue continues.",
        "mr": "तक्रार {ref}: पूर्वीचा आणि नंतरचा फोटो पाहण्यासाठी तक्रार कार्ड उघडा. दुरुस्त झाले असेल तर पुष्टी करा, नाहीतर पुन्हा उघडा.",
        "hi": "शिकायत {ref}: पहले और बाद का फ़ोटो देखने के लिए शिकायत कार्ड खोलें। ठीक हुआ हो तो पुष्टि करें, वरना शिकायत फिर खोलें।",
    },
    "radar_top": {
        "en": "Highest SLA risk right now: {zone} · {level} (score {score}). Open the Area Map to see the radar.",
        "mr": "सध्या सर्वाधिक मुदत-जोखीम: {zone} · {level} (गुण {score}). रडार पाहण्यासाठी परिसर नकाशा उघडा.",
        "hi": "अभी सबसे ज़्यादा समय-सीमा जोखिम: {zone} · {level} (स्कोर {score}). रडार देखने के लिए क्षेत्र मानचित्र खोलें।",
    },
    "radar_none": {
        "en": "No SLA risk hotspot is available yet. Open the Area Map for zone updates.",
        "mr": "अद्याप मुदत-जोखीम ठिकाण उपलब्ध नाही. परिसर नकाशावर अद्यतने पाहा.",
        "hi": "अभी समय-सीमा जोखिम स्थान उपलब्ध नहीं है। क्षेत्र मानचित्र पर अपडेट देखें।",
    },
    "timeline": {
        "en": "Enter the CR reference in Track a complaint to see its public timeline. Private cases have no public timeline.",
        "mr": "सार्वजनिक घटनाक्रम पाहण्यासाठी तक्रारीचा CR क्रमांक टाका. खाजगी तक्रारींचा घटनाक्रम सार्वजनिक नसतो.",
        "hi": "सार्वजनिक समयरेखा देखने के लिए शिकायत का CR नंबर डालें। निजी शिकायतों की समयरेखा सार्वजनिक नहीं होती।",
    },
    "hours": {"en": "h", "mr": " तास", "hi": " घंटे"},
    "policy_title": {
        "en": "Service timelines:",
        "mr": "सेवेची कालमर्यादा:",
        "hi": "सेवा समय-सीमाएँ:",
    },
    "error_start_new": {
        "en": "Start a new conversation for a new complaint.",
        "mr": "नवीन तक्रारीसाठी नवीन संवाद सुरू करा.",
        "hi": "नई शिकायत के लिए नई बातचीत शुरू करें।",
    },
    "error_already_joined": {
        "en": "You have already joined this complaint.",
        "mr": "तुम्ही या तक्रारीत आधीच सहभागी आहात.",
        "hi": "आप इस शिकायत से पहले ही जुड़ चुके हैं।",
    },
    "error_conflict": {
        "en": "Something changed. Refresh and try again.",
        "mr": "काहीतरी बदलले आहे. रिफ्रेश करून पुन्हा प्रयत्न करा.",
        "hi": "कुछ बदल गया है। रीफ़्रेश करके फिर कोशिश करें।",
    },
}

PROMPT_KEYS = {
    "description": "ask_description",
    "category": "ask_category",
    "zone": "ask_zone",
    "urgency": "ask_urgency",
    "affected": "ask_affected",
}


def t(key: str, lang: str = "en", **values) -> str:
    row = REPLIES[key]
    if lang not in LANGS:
        lang = "en"
    text = row.get(lang) or row["en"]
    return text.format(**values) if values else text


DEADLINE_NOTICES = {
    "pre_breach": (
        "Due within four hours",
        "चार तासांत मुदत संपेल",
        "चार घंटे में समय सीमा समाप्त होगी",
    ),
    "breach": (
        "Overdue · Supervisor queue",
        "मुदत संपली · पर्यवेक्षकांकडे",
        "समय सीमा पार · पर्यवेक्षक के पास",
    ),
    "department_escalation": (
        "24h overdue · Department head",
        "२४ तास विलंब · विभागप्रमुख",
        "२४ घंटे की देरी · विभाग प्रमुख",
    ),
    "district_escalation": (
        "48h overdue · District administration",
        "४८ तास विलंब · जिल्हा प्रशासन",
        "४८ घंटे की देरी · जिला प्रशासन",
    ),
    "mandatory_review": (
        "72h overdue · Review required",
        "७२ तास विलंब · तपासणी आवश्यक",
        "७२ घंटे की देरी · समीक्षा आवश्यक",
    ),
    "delay_update": ("Revised completion estimate", "सुधारित वेळ", "संशोधित समय"),
    "admin_review": (
        "Administrative review recorded",
        "प्रशासकीय तपासणी नोंदवली",
        "प्रशासनिक समीक्षा दर्ज हुई",
    ),
}
