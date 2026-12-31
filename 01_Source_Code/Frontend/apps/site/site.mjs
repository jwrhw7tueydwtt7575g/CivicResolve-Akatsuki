import { areaPreview } from "./area-preview.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  CirclePlay,
  Download,
  Globe2,
  MapPin,
  MapPinned,
  Languages,
  ShieldCheck,
  Menu,
  X,
  Layers,
  Smartphone,
  Monitor,
  MessagesSquare,
  Camera,
  Users,
  BadgeCheck,
  WifiOff,
  ExternalLink,
} from "lucide-react";
const icon = (shape) =>
  renderToStaticMarkup(
    createElement(shape, { size: 20, strokeWidth: 1.8, "aria-hidden": true }),
  );
const repo = "https://github.com/jwrhw7tueydwtt7575g/CivicResolve";
export function render(locale, files) {
  const lang = ["mr", "hi"].includes(locale) ? locale : "en";
  const t = (en, mr, hi) => ({ en, mr, hi })[lang];
  const how = t("How it works", "कसे काम करते", "कैसे काम करता है"),
    features = t("Features", "वैशिष्ट्ये", "सुविधाएँ"),
    get = t("Downloads", "डाउनलोड", "डाउनलोड"),
    contact = t("Contact us", "संपर्क साधा", "संपर्क करें"),
    web = t("Open web app", "वेब ॲप उघडा", "वेब ऐप खोलें");
  const links = [
    ["how", how],
    ["features", features],
    ["downloads", get],
    ["contact", contact],
  ]
    .map(([k, l]) => `<a href="#${k}">${l}</a>`)
    .join("");
  const brand = `<a class="brand" href="#home"><img width="40" height="40" alt="" src="/logo.svg">CivicResolve</a>`;
  const open = `<a class="btn" href="/app/?lang=${lang}">${web} ${icon(ArrowUpRight)}</a>`;
  const stat = [
    [MapPinned, "16", t("Talukas covered", "तालुके", "तालुके")],
    [Layers, "30", t("Civic services", "नागरी सेवा", "नागरिक सेवाएँ")],
    [Languages, "3", t("Languages", "भाषा", "भाषाएँ")],
    [
      WifiOff,
      t("Offline", "ऑफलाइन", "ऑफलाइन"),
      t("Draft support", "मसुदा जतन", "ड्राफ़्ट सेव करें"),
    ],
  ];
  const slides = [
    [
      "chat",
      Camera,
      t("Report an issue", "समस्या नोंदवा", "समस्या दर्ज करें"),
      t(
        "Describe a pothole or water outage in Marathi, Hindi or English. Add a photo or use your voice.",
        "खड्डा किंवा पाणीपुरवठ्याची समस्या मराठी, हिंदी किंवा इंग्रजीत सांगा. फोटो जोडा किंवा बोला.",
        "गड्ढे या पानी की समस्या मराठी, हिंदी या अंग्रेज़ी में बताएँ। फ़ोटो जोड़ें या बोलें।",
      ),
    ],
    [
      "join",
      Users,
      t("Review or join", "तपासा किंवा सहभागी व्हा", "जाँचें या जुड़ें"),
      t(
        "Check the suggested service and area. Join a nearby report or confirm your own to get a case number.",
        "सेवा व परिसर तपासा. जवळच्या तक्रारीत सहभागी व्हा किंवा स्वतःची तक्रार पाठवून क्रमांक मिळवा.",
        "सेवा और इलाका जाँचें। पास की शिकायत से जुड़ें या अपनी शिकायत भेजकर नंबर पाएँ।",
      ),
    ],
    [
      "thread",
      BadgeCheck,
      t("Follow the fix", "प्रगती पाहा", "प्रगति देखें"),
      t(
        "Track updates, message the officer and check the after photo. Confirm the fix or reopen your case.",
        "प्रगती पाहा, अधिकाऱ्यांना संदेश पाठवा आणि कामाचा फोटो तपासा. पुष्टी करा किंवा तक्रार पुन्हा उघडा.",
        "अपडेट देखें, अधिकारी को संदेश भेजें और काम का फ़ोटो जाँचें। पुष्टि करें या शिकायत फिर खोलें।",
      ),
    ],
  ];
  const download = (key, label) =>
    files[key]
      ? `<a class="btn" download href="${files[key].route}">${icon(Download)} ${label} <small>${files[key].mb} MB</small></a>`
      : `<small>${label} · ${t("Build unavailable", "बिल्ड उपलब्ध नाही", "बिल्ड उपलब्ध नहीं")}</small>`;
  const close = t("Close", "बंद करा", "बंद करें");
  return `<!doctype html><html lang="${lang}"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>CivicResolve — ${t("Civic reporting for Nanded", "नांदेडसाठी नागरी तक्रारी", "नांदेड़ के लिए नागरिक शिकायतें")}</title>
 <meta name="description" content="Report local issues, join nearby complaints and track repairs across Nanded in Marathi, Hindi and English. Explore the CivicResolve demo.">
 <link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/site.css"><link rel="preload" as="image" href="/nanded.webp">
 <script defer src="/site.js"></script></head><body id="home">
 <header><div class="wrap bar">${brand}<nav id="nav">${links}<a class="mobile-web" href="/app/?lang=${lang}">${web} ${icon(ArrowUpRight)}</a></nav>
 <div class="actions"><label class="locale">${icon(Globe2)}<select aria-label="Language">${[
   ["en", "English"],
   ["mr", "मराठी"],
   ["hi", "हिन्दी"],
 ]
   .map(
     ([k, l]) =>
       `<option value="${k}" ${k === lang ? "selected" : ""}>${l}</option>`,
   )
   .join("")}</select>${icon(ChevronDown)}</label>${open}
 <button id="menu" aria-controls="nav" aria-expanded="false" aria-label="${t("Menu", "मेनू", "मेन्यू")}">${icon(Menu)}${icon(X)}</button></div></div></header>
 <main>
 <section class="hero"><div class="wrap"><div class="copy">
 <div class="location">${icon(MapPin)} ${t("Nanded, Maharashtra", "नांदेड, महाराष्ट्र", "नांदेड़, महाराष्ट्र")}</div>
 <h1>${t("Your city.", "आपलं शहर.", "आपका शहर।")}<br><em>${t("Your voice.", "आपला आवाज.", "आपकी आवाज़।")}</em></h1>
 <p>${t("Report local issues and track repairs in your neighbourhood, in Marathi, Hindi or English.", "स्थानिक समस्या नोंदवा, प्रगती पाहा आणि आपला परिसर सुधारा. हे सर्व आपल्या भाषेत.", "स्थानीय समस्याएँ दर्ज करें, प्रगति देखें और अपना इलाका बेहतर बनाएँ। सब कुछ अपनी भाषा में।")}</p>
 <div class="buttons"><a class="btn" href="#downloads">${icon(Download)} ${t("Download app", "ॲप डाउनलोड करा", "ऐप डाउनलोड करें")}</a><button class="btn outline" id="tour">${icon(CirclePlay)} ${t("See how it works", "कसे काम करते ते पहा", "कैसे काम करता है देखें")}</button></div>
 </div></div></section>
 <div class="stats"><div class="wrap">${stat.map(([ic, v, l]) => `<div class="stat"><span>${icon(ic)}</span><div><strong>${v}</strong>${l}</div></div>`).join("")}</div></div>
 <section class="wrap section" id="how"><div class="kicker">${how}</div><h2>${t("From report to resolution", "तक्रारीपासून निराकरणापर्यंत", "शिकायत से समाधान तक")}</h2>
 <div class="walk"><div class="steps">${slides.map(([, ic, title, desc], i) => `<button class="step" aria-pressed="${i === 0}" data-slide="${i}"><span>0${i + 1}</span><div><b>${title}</b><p>${desc}</p></div>${icon(ic)}</button>`).join("")}</div>
 <button id="preview" aria-label="${t("Enlarge app preview", "मोठे चित्र पहा", "बड़ा चित्र देखें")}"><img src="/chat.jpg" loading="lazy" alt="${slides[0][2]}">${icon(ExternalLink)}</button></div>
 </section>
 <section id="features"><div class="wrap section"><div class="kicker">${features}</div><h2>${t("A closer look at your neighbourhood", "तुमच्या परिसराची माहिती", "अपने इलाके की जानकारी")}</h2>
 <div class="grid">${[
   [
     MapPinned,
     t("Local updates", "स्थानिक बातम्या", "स्थानीय अपडेट"),
     t(
       "Explore all 16 talukas on the offline map. Check verified notices and repair estimates when connected.",
       "ऑफलाइन नकाशावर १६ तालुके पहा. ऑनलाइन आल्यावर सत्यापित सूचना व दुरुस्तीची वेळ तपासा.",
       "ऑफलाइन नक्शे पर 16 तालुके देखें। ऑनलाइन आने पर सत्यापित सूचनाएँ और मरम्मत का समय देखें।",
     ),
   ],
   [
     MessagesSquare,
     t("Multilingual chat", "बहुभाषिक संवाद", "बहुभाषी चैट"),
     t(
       "Switch languages mid-conversation. Listen to replies using a supported voice on your device.",
       "संभाषणात भाषा बदला. तुमच्या उपकरणावरील उपलब्ध आवाजात उत्तरे ऐका.",
       "बातचीत के बीच भाषा बदलें। अपने डिवाइस की उपलब्ध आवाज़ में उत्तर सुनें।",
     ),
   ],
   [
     ShieldCheck,
     t("Privacy controls", "गोपनीयता", "गोपनीयता"),
     t(
       "Case messages mask personal details. You decide whether to share a callback number and can revoke access.",
       "संदेशातील वैयक्तिक माहिती लपवली जाते. संपर्क क्रमांक देण्याची परवानगी कधीही मागे घ्या.",
       "संदेशों में निजी जानकारी छिपती है। कॉलबैक नंबर साझा करने की अनुमति कभी भी वापस लें।",
     ),
   ],
 ]
   .map(
     ([ic, title, desc]) =>
       `<article>${icon(ic)}<h3>${title}</h3><p>${desc}</p></article>`,
   )
   .join("")}</div></div></section>
 ${areaPreview(lang)}
 <section class="wrap section" id="downloads"><div class="kicker">${get}</div><h2>${t("Choose your device", "तुमचे उपकरण निवडा", "अपना डिवाइस चुनें")}</h2>
 <p>${t("CivicResolve is a demo. Use sample data only. Reports do not reach municipal services.", "ही चाचणी आवृत्ती आहे. नमुना माहितीच वापरा. तक्रारी नगरपालिकेला पाठवल्या जात नाहीत.", "यह डेमो है। केवल नमूना डेटा इस्तेमाल करें। शिकायतें नगरपालिका को नहीं भेजी जातीं।")}</p>
 <div class="grid downloads">
 <article>${icon(Globe2)}<h3>${t("Web app", "वेब ॲप", "वेब ऐप")}</h3><p>${t("Open in your browser on a phone, tablet or computer. No installation required. Keep this tab open for unsynced drafts.", "फोन किंवा संगणकाच्या ब्राउझरमध्ये वापरा. इन्स्टॉल करण्याची गरज नाही. सिंक होईपर्यंत टॅब उघडा ठेवा.", "फ़ोन या कंप्यूटर के ब्राउज़र में खोलें। इंस्टॉल करने की ज़रूरत नहीं। सिंक होने तक टैब खुला रखें।")}</p>${open}</article>
 <article>${icon(Smartphone)}<h3>Android</h3><p>${t("Preview APK with a test signature. Enter the trusted HTTPS server address from your demo organizer at first launch.", "चाचणीसाठी APK. सुरू करताना आयोजकांनी दिलेला विश्वसनीय HTTPS पत्ता भरा.", "टेस्ट हस्ताक्षर वाला APK। पहली बार खोलते समय आयोजक से मिला विश्वसनीय HTTPS पता डालें।")}</p>${download("android", "APK")}</article>
 <article>${icon(Monitor)}<h3>Linux desktop</h3><p>${t("Unsigned x64 preview. Start the local CivicResolve backend on port 8741 before signing in.", "स्वाक्षरी नसलेली x64 चाचणी आवृत्ती. प्रवेशापूर्वी पोर्ट 8741 वर स्थानिक सर्व्हर सुरू करा.", "बिना हस्ताक्षर का x64 प्रीव्यू। साइन इन से पहले पोर्ट 8741 पर स्थानीय सर्वर चलाएँ।")}</p>${download("linux", "AppImage")}${download("deb", "Debian")}</article>
 </div><div class="subrow"><span>${t("On iOS, Windows or macOS? Use the web app.", "iOS, Windows किंवा macOS साठी वेब ॲप वापरा.", "iOS, Windows या macOS पर वेब ऐप खोलें।")}</span><a href="/downloads/SHA256SUMS.txt">SHA-256 ${icon(ArrowUpRight)}</a><a href="${repo}#readme">${t("Setup guide", "मार्गदर्शक", "सेटअप गाइड")} ${icon(ArrowUpRight)}</a></div></section>
 <section id="contact"><div class="wrap section contact"><div><div class="kicker">${contact}</div><h2>${t("Get in touch", "आमच्याशी बोला", "हमसे बात करें")}</h2><p>${t("Have a question about the app, a suggestion or a partnership idea? Send a note to the project team.", "ॲपबद्दल प्रश्न, सूचना किंवा सहकार्याची कल्पना आहे? प्रकल्प टीमला संदेश पाठवा.", "ऐप पर सवाल, सुझाव या साझेदारी का विचार है? प्रोजेक्ट टीम को संदेश भेजें।")}</p><a href="${repo}/issues">${t("Public issues on GitHub", "GitHub वरील सार्वजनिक चर्चा", "GitHub पर सार्वजनिक चर्चा")} ${icon(ArrowUpRight)}</a></div>
 <form action="/contact" method="post">
 <label>${t("Email address", "ईमेल पत्ता", "ईमेल पता")}<input type="email" required name="email" autocomplete="email" maxlength="254" placeholder="you@example.com"></label>
 <label>${t("Topic", "विषय", "विषय")}<select name="topic"><option value="support">${t("App support", "ॲप मदत", "ऐप सहायता")}</option><option value="feedback">${t("Feedback", "अभिप्राय", "सुझाव")}</option><option value="partnership">${t("Partnership", "भागीदारी", "साझेदारी")}</option></select></label>
 <label>${t("Message", "संदेश", "संदेश")}<textarea required minlength="10" maxlength="2000" rows="4" name="message" placeholder="${t("How can we help?", "कशी मदत करू?", "हम कैसे मदद करें?")}"></textarea></label>
 <small>${t("Saved in the project inbox on this server. Do not include case details, passwords or identity numbers.", "संदेश या सर्व्हरवरील प्रकल्पाच्या इनबॉक्समध्ये साठवला जाईल. तक्रारीचा तपशील, पासवर्ड किंवा ओळख क्रमांक लिहू नका.", "संदेश इस सर्वर के प्रोजेक्ट इनबॉक्स में सहेजा जाएगा। शिकायत, पासवर्ड या पहचान नंबर न लिखें।")}</small>
 <button class="btn">${t("Send message", "संदेश पाठवा", "संदेश भेजें")} ${icon(ArrowRight)}</button>
 <output role="status" data-retry="${t("Unable to send. Try again later.", "संदेश पाठवता आला नाही. पुन्हा प्रयत्न करा.", "संदेश नहीं भेजा गया। फिर प्रयास करें।")}" data-success="${t("Message received. Reference", "संदेश मिळाला. क्रमांक", "संदेश मिला। नंबर")}" data-error="${t("Could not send. Check your email and enter at least 10 characters.", "ईमेल तपासा आणि किमान १० अक्षरे लिहा.", "ईमेल जाँचें और कम से कम 10 अक्षर लिखें।")}" data-wait="${t("Please wait a minute and try again.", "एक मिनिट थांबून पुन्हा प्रयत्न करा.", "एक मिनट बाद फिर प्रयास करें।")}"></output>
 </form></div></section></main>
 <footer><div class="wrap">${brand}<span>© 2026 CivicResolve</span><a href="#home">${t("Back to top", "वर जा", "ऊपर जाएँ")} ↑</a></div></footer>
 <dialog aria-label="${how}"><button id="close" aria-label="${close}">${icon(X)}</button>
 ${slides.map(([img, , title, desc], i) => `<div class="slide" hidden><img loading="lazy" src="/${img}.jpg" alt="${title}"><h3>0${i + 1} · ${title}</h3><p>${desc}</p></div>`).join("")}
 <div class="controls"><button id="prev" aria-label="${t("Previous", "मागे", "पिछला")}">${icon(ArrowLeft)}</button><button id="next" aria-label="${t("Next", "पुढे", "आगे")}">${icon(ArrowRight)}</button>${open}</div>
 </dialog></body></html>`;
}
