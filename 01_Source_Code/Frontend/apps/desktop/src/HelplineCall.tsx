import { useEffect, useRef, useState } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  Square,
  Volume2,
  RotateCcw,
  Check,
  Copy,
  Search,
  X,
} from "lucide-react";
import {
  nandedTalukas,
  statusLabel,
  talukaName,
  categoryText,
  localDate,
  type Locale,
} from "@civic/design";
import {
  answer,
  DTMF_FREQS,
  DTMF_KEYS,
  helplineBadge,
  initialCall,
  keyLabels,
  keypadHint,
  keypadMode,
  question,
  readback,
  spokenPrompt,
  submittedSpokenPrompt,
  summaryActionLabels,
  summarySpokenPrompt,
  trackSpokenPrompt,
} from "@civic/design/helpline";
import type { Chat, Client, Ticket } from "@civic/contracts";

const copy = {
  en: {
    title: "Helpline Call (Demo)",
    banner: "Simulation · no real phone call is made",
    call: "Call 1800-000-1234",
    end: "End call",
    ring: "Ringing…",
    connected: "Connected",
    help: "Synthetic data only. Dial 1, 2, or 3 with voice guidance to submit or track a complaint. Saved straight to History.",
    owner: "Complaint owner",
    agree: "This account belongs to the person I’m helping.",
    reply: "Your answer",
    next: "Next",
    mic: "Speak",
    stop: "Stop",
    listen: "Replay",
    keys: "Keypad",
    track: "Track",
    back: "Back",
    invalid: "Check your answer or dial one of the highlighted keys.",
    fail: "Could not reach the helpline service. Try again.",
    voice: "Voice unavailable. Dial a key or type your answer.",
    consent:
      "Send this recording to the configured speech service for transcription? Use synthetic speech only.",
    wait: "Please wait…",
    edit: "Check the transcript, then press Next.",
    reset: "Start over",
    close: "Close",
    muted: "Voice off",
    unmuted: "Voice on",
    submittedTitle: "Complaint submitted",
    openHistory: "Open in History",
    newCall: "New call",
    copyRef: "Copy ref",
    copied: "Copied",
    trackTitle: "Track complaints",
    trackHint: "Dial 1–3 for recent cases, or enter a CR reference",
    trackPlaceholder: "CR-...",
    noCases: "No submitted complaints yet.",
    notFound: "No complaint found for that reference.",
    deadline: "Deadline",
    trackKey: "Track complaint",
    submitHint: "1 Submit · 2 Review draft · 3 Edit problem",
    doneHint: "1 History · 2 New call · 3 Track all",
  },
  mr: {
    title: "हेल्पलाइन कॉल (डेमो)",
    banner: "सिम्युलेशन · खरा कॉल केला जात नाही",
    call: "कॉल करा 1800-000-1234",
    end: "कॉल बंद करा",
    ring: "रिंग वाजत आहे…",
    connected: "कॉल जोडला",
    help: "फक्त काल्पनिक माहिती वापरा. आवाजाच्या सूचनांनुसार १, २ किंवा ३ दाबून तक्रार नोंदवा किंवा स्थिती पहा. सर्व नोंदी इतिहासात दिसतील.",
    owner: "तक्रारदाराचे खाते",
    agree: "हे खाते मी ज्यांना मदत करत आहे त्यांचे आहे.",
    reply: "तुमचे उत्तर",
    next: "पुढे",
    mic: "बोला",
    stop: "थांबवा",
    listen: "पुन्हा ऐका",
    keys: "कीपॅड",
    track: "स्थिती पहा",
    back: "मागे",
    invalid: "उत्तर तपासा किंवा ठळक केलेली की दाबा.",
    fail: "जोडणी झाली नाही. पुन्हा प्रयत्न करा.",
    voice: "आवाज उपलब्ध नाही. की दाबा किंवा लिहा.",
    consent:
      "या उत्तराचे लिखाण करण्यासाठी ते आवाज सेवेकडे पाठवायचे का? काल्पनिक माहितीच वापरा.",
    wait: "कृपया थांबा…",
    edit: "लिखाण तपासा आणि पुढे दाबा.",
    reset: "पुन्हा सुरू करा",
    close: "बंद करा",
    muted: "आवाज बंद",
    unmuted: "आवाज सुरू",
    submittedTitle: "तक्रार नोंदवली गेली",
    openHistory: "इतिहासात पहा",
    newCall: "नवीन कॉल",
    copyRef: "क्रमांक कॉपी",
    copied: "कॉपी झाले",
    trackTitle: "तक्रारींची स्थिती",
    trackHint: "अलीकडील तक्रारीसाठी १–३ दाबा किंवा CR क्रमांक टाका",
    trackPlaceholder: "CR-...",
    noCases: "अद्याप कोणतीही नोंदवलेली तक्रार नाही.",
    notFound: "या क्रमांकाची तक्रार सापडली नाही.",
    deadline: "अंतिम मुदत",
    trackKey: "स्थिती पहा",
    submitHint: "१ पाठवा · २ मसुदा तपासा · ३ समस्या बदला",
    doneHint: "१ इतिहास · २ नवीन कॉल · ३ सर्व तक्रारी",
  },
  hi: {
    title: "हेल्पलाइन कॉल (डेमो)",
    banner: "सिमुलेशन · असली कॉल नहीं होती",
    call: "कॉल करें 1800-000-1234",
    end: "कॉल समाप्त करें",
    ring: "घंटी बज रही है…",
    connected: "कॉल जुड़ गई",
    help: "केवल काल्पनिक जानकारी दें। आवाज़ के साथ 1, 2 या 3 दबाकर शिकायत दर्ज करें या स्थिति देखें। सभी रिकॉर्ड इतिहास में दिखेंगे।",
    owner: "शिकायतकर्ता का खाता",
    agree: "यह खाता उसी व्यक्ति का है जिसकी मैं मदद कर रहा हूँ।",
    reply: "आपका जवाब",
    next: "आगे",
    mic: "बोलें",
    stop: "रोकें",
    listen: "फिर सुनें",
    keys: "कीपैड",
    track: "स्थिति देखें",
    back: "वापस",
    invalid: "जवाब जाँचें या हाइलाइट की हुई कुंजी दबाएँ।",
    fail: "सेवा से संपर्क नहीं हो पाया। फिर प्रयास करें।",
    voice: "आवाज़ उपलब्ध नहीं है। कुंजी दबाएँ या लिखें।",
    consent: "लिखने के लिए यह रिकॉर्डिंग वॉइस सेवा को भेजें? केवल काल्पनिक जानकारी दें।",
    wait: "कृपया रुकें…",
    edit: "लिखा हुआ जवाब जाँचें और आगे दबाएँ।",
    reset: "दोबारा शुरू करें",
    close: "बंद करें",
    muted: "आवाज़ बंद",
    unmuted: "आवाज़ चालू",
    submittedTitle: "शिकायत दर्ज हो गई",
    openHistory: "इतिहास में खोलें",
    newCall: "नई कॉल",
    copyRef: "नंबर कॉपी",
    copied: "कॉपी हुआ",
    trackTitle: "शिकायत स्थिति",
    trackHint: "हाल की शिकायत के लिए 1–3 दबाएँ या CR नंबर डालें",
    trackPlaceholder: "CR-...",
    noCases: "अभी कोई दर्ज शिकायत नहीं है।",
    notFound: "इस नंबर की कोई शिकायत नहीं मिली।",
    deadline: "समय सीमा",
    trackKey: "स्थिति देखें",
    submitHint: "1 जमा करें · 2 मसौदा जाँचें · 3 समस्या बदलें",
    doneHint: "1 इतिहास · 2 नई कॉल · 3 सभी शिकायतें",
  },
};

const TTS_LANG: Record<string, string> = {
  en: "en-IN",
  mr: "mr-IN",
  hi: "hi-IN",
};

function playDtmf(key: string) {
  const pair = DTMF_FREQS[key];
  if (!pair || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.value = 0.06;
    gain.connect(ctx.destination);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.frequency.value = pair[0];
    oscB.frequency.value = pair[1];
    oscA.connect(gain);
    oscB.connect(gain);
    oscA.start();
    oscB.start();
    setTimeout(() => {
      try {
        oscA.stop();
        oscB.stop();
        void ctx.close();
      } catch {
        /* ignore */
      }
    }, 95);
  } catch {
    /* audio playback blocked or unavailable */
  }
}

function speakIvr(text: string, lang: Locale, requireLocal: boolean) {
  if (!text || typeof window === "undefined") return;
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const target = (TTS_LANG[lang] ?? "en-IN").toLowerCase();
    const prefix = target.split("-")[0];
    const voices = synth.getVoices();
    const norm = (v: string) => v.replace(/_/g, "-").toLowerCase();
    const picked =
      voices.find((v) => v.localService && norm(v.lang) === target) ??
      voices.find(
        (v) => v.localService && norm(v.lang).startsWith(prefix + "-"),
      ) ??
      voices.find((v) => v.localService && norm(v.lang) === prefix) ??
      (requireLocal
        ? undefined
        : (voices.find((v) => norm(v.lang) === target) ??
          voices.find((v) => norm(v.lang).startsWith(prefix + "-")) ??
          voices.find((v) => norm(v.lang) === prefix)));
    if (requireLocal && !picked) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = TTS_LANG[lang] ?? "en-IN";
    if (picked) u.voice = picked;
    u.rate = 0.98;
    synth.speak(u);
  } catch {
    /* speech engine unavailable; prompt text remains visible */
  }
}

function stopIvr() {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}

type CallView = "call" | "submitted" | "track";

export function HelplineDialog({
  c,
  lang,
  onClose,
  onDraftReady,
  onOpenHistory,
}: {
  c: Client;
  lang: Locale;
  onClose: () => void;
  onDraftReady: (lang: Locale) => void;
  onOpenHistory: (chat: string, lang: Locale) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "ring" | "connected">("idle");
  const [view, setView] = useState<CallView>("call");
  const [seconds, setSeconds] = useState(0);
  const [state, setState] = useState(() => initialCall(lang));
  const [input, setInput] = useState("");
  const [trackRef, setTrackRef] = useState("");
  const [pickedTicket, setPickedTicket] = useState<Ticket | null>(null);
  const [submitted, setSubmitted] = useState<Ticket | null>(null);
  const [copied, setCopied] = useState(false);
  const [warning, setWarning] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [spoken, setSpoken] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);
  const [keypadOpen, setKeypadOpen] = useState(true);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [safe, setSafe] = useState({ problem: "", locality: "" });
  const active = useRef(true);
  const consented = useRef(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingDraftRef = useRef<Chat | null>(null);
  const pendingOpRef = useRef<string | null>(null);

  const t = copy[state.lang];
  const q = question(state);
  const padMode = keypadMode(state);
  const baseLabels = keyLabels(state);
  const helplineChats = new Set(
    c.history
      .filter((h) => h.draft.channel === "helpline_sim")
      .map((h) => h.chat),
  );
  const recentCases = c.cases.slice(0, 3);
  const summaryText =
    state.step === "summary"
      ? readback({ ...state, ...safe }, talukaName(state.zone, state.lang))
      : "";
  const prompt =
    view === "submitted" && submitted
      ? `${t.submittedTitle}: ${submitted.ref} · ${statusLabel(submitted.state, state.lang)}`
      : view === "track"
        ? pickedTicket
          ? `${pickedTicket.ref} · ${statusLabel(pickedTicket.state, state.lang)} · ${talukaName(pickedTicket.zone, state.lang)}`
          : t.trackTitle
        : (summaryText ? summaryText + ". " : "") + q.text;

  const padLabels: Record<string, string> =
    view === "submitted"
      ? { 1: t.openHistory, 2: t.newCall, 3: t.track }
      : view === "track"
        ? recentCases.length
          ? Object.fromEntries(
              recentCases.map((item, i) => [String(i + 1), item.ref.slice(-4)]),
            )
          : { 1: t.back }
        : state.step === "summary"
          ? summaryActionLabels(state.lang)
          : state.step === "who"
            ? { ...baseLabels, 3: t.trackKey }
            : baseLabels;

  const padHint =
    view === "submitted"
      ? t.doneHint
      : view === "track"
        ? recentCases.length
          ? t.trackHint
          : t.back
        : state.step === "summary"
          ? t.submitHint
          : keypadHint(state);

  const voiceText =
    view === "submitted" && submitted
      ? submittedSpokenPrompt(
          state.lang,
          submitted.ref,
          statusLabel(submitted.state, state.lang),
        )
      : view === "track"
        ? pickedTicket
          ? `${pickedTicket.ref.replace(/^CR-/, "C R ")}. ${statusLabel(pickedTicket.state, state.lang)}. ${talukaName(pickedTicket.zone, state.lang)}.`
          : trackSpokenPrompt(
              state.lang,
              recentCases.map((item) => ({
                ref: item.ref,
                stateText: statusLabel(item.state, state.lang),
                zoneText: talukaName(item.zone, state.lang),
              })),
            )
        : state.step === "summary"
          ? summarySpokenPrompt(state, summaryText)
          : state.step === "who"
            ? `${spokenPrompt(state, summaryText)} ${state.lang === "mr" ? "तक्रार स्थितीसाठी ३ दाबा." : state.lang === "hi" ? "शिकायत स्थिति के लिए 3 दबाएँ।" : "Press 3 to track a complaint."}`
            : spokenPrompt(state, summaryText);

  const needsOwner = view === "call" && state.step === "name" && !accepted;
  const blocked = busy || recording || needsOwner;
  const account = c.auth?.account ?? "";

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      stopIvr();
      if (recRef.current?.state === "recording") recRef.current.stop();
    };
  }, []);

  useEffect(() => {
    if (phase === "ring") {
      const id = setTimeout(() => setPhase("connected"), 1200);
      return () => clearTimeout(id);
    }
    if (phase === "connected") {
      const started = Date.now();
      const id = setInterval(
        () => setSeconds(Math.floor((Date.now() - started) / 1000)),
        1000,
      );
      return () => clearInterval(id);
    }
  }, [phase]);

  useEffect(() => {
    if (phase === "connected" && voiceOn) {
      speakIvr(
        voiceText,
        state.lang,
        (view === "call" && state.step === "summary") || view === "submitted",
      );
    }
  }, [phase, voiceText, state.lang, state.step, view, voiceOn]);

  useEffect(() => {
    if (phase !== "connected") return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        stopIvr();
        onClose();
        return;
      }
      if (document.activeElement === inputRef.current) return;
      if (DTMF_KEYS.includes(e.key as (typeof DTMF_KEYS)[number])) {
        e.preventDefault();
        dialKey(e.key);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function replay() {
    if (voiceOn) {
      speakIvr(
        voiceText,
        state.lang,
        (view === "call" && state.step === "summary") || view === "submitted",
      );
    }
  }

  function resetCall() {
    stopIvr();
    pendingDraftRef.current = null;
    pendingOpRef.current = null;
    setView("call");
    setSubmitted(null);
    setPickedTicket(null);
    setTrackRef("");
    setState(initialCall(state.lang));
    setSpoken("");
    setWarning("");
    setInput("");
    setAccepted(false);
    setKeypadOpen(true);
  }

  async function finalizeDraft(submitNow: boolean) {
    if (busy || !active.current) return;
    stopIvr();
    setWarning("");
    setBusy(true);
    try {
      const entry =
        pendingDraftRef.current ??
        (await c.request<Chat>("helpline/draft", {
          lang: state.lang,
          problem: state.problem,
          locality: state.locality,
          zone: state.zone,
          affected: state.affected,
          urgency: state.urgency,
          role: state.role,
          on_behalf_of: state.name,
          owner_account: account,
          read_back: true,
        }));
      pendingDraftRef.current = entry;
      if (!active.current) return;
      if (!submitNow || entry.draft.missing?.length) {
        c.openCallDraft(entry);
        await c.refresh();
        onDraftReady(state.lang);
        return;
      }
      const op = pendingOpRef.current ?? crypto.randomUUID();
      pendingOpRef.current = op;
      const receipt = await c.request<Ticket>(
        "intake/sessions/" + encodeURIComponent(entry.chat) + "/confirm",
        {
          version: entry.version,
          confirm: true,
          operation: op,
        },
      );
      if (!active.current) return;
      c.openCallDraft(entry);
      await c.refresh();
      await c.sync();
      pendingDraftRef.current = null;
      pendingOpRef.current = null;
      setSubmitted(receipt);
      setCopied(false);
      setView("submitted");
      setKeypadOpen(true);
    } catch {
      if (active.current) setWarning(t.fail);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  function lookupRef(raw: string) {
    const clean = raw.trim().toUpperCase();
    if (!clean) return;
    const found = c.cases.find(
      (item) =>
        item.ref.toUpperCase() === clean ||
        item.ref.toUpperCase().endsWith(clean),
    );
    if (!found) {
      setPickedTicket(null);
      setWarning(t.notFound);
      return;
    }
    setWarning("");
    setPickedTicket(found);
  }

  async function submit(value: string) {
    if (blocked || !active.current) return;
    if (view === "call" && state.step === "who" && value.trim() === "3") {
      stopIvr();
      setWarning("");
      setPickedTicket(null);
      setView("track");
      void c.refresh();
      return;
    }
    if (view === "call" && state.step === "summary") {
      if (value.trim() === "1") {
        await finalizeDraft(true);
        return;
      }
      if (value.trim() === "2") {
        await finalizeDraft(false);
        return;
      }
      if (value.trim() === "3") {
        stopIvr();
        pendingDraftRef.current = null;
        pendingOpRef.current = null;
        setWarning("");
        setInput("");
        setState({ ...state, step: "problem" });
        return;
      }
    }
    const next = answer(state, value, nandedTalukas);
    if (!next) {
      setWarning(t.invalid);
      return;
    }
    stopIvr();
    setWarning("");
    setBusy(true);
    try {
      if (next === "review") {
        setBusy(false);
        await finalizeDraft(true);
        return;
      }
      if (next.step === "summary") {
        const preview = await c.request<{ problem: string; locality: string }>(
          "helpline/preview",
          { problem: next.problem, locality: next.locality },
        );
        if (!active.current) return;
        setSafe(preview);
      }
      pendingDraftRef.current = null;
      pendingOpRef.current = null;
      setSpoken(value);
      setInput("");
      setState(next);
      if (keypadMode(next) !== "text") setKeypadOpen(true);
    } catch {
      if (active.current) setWarning(t.fail);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  function dialKey(d: string) {
    if (blocked) return;
    playDtmf(d);
    setPressedKey(d);
    setTimeout(() => setPressedKey((cur) => (cur === d ? null : cur)), 180);
    if (view === "submitted" && submitted) {
      if (d === "1") {
        stopIvr();
        onOpenHistory(submitted.chat, state.lang);
      } else if (d === "2") {
        resetCall();
      } else if (d === "3") {
        stopIvr();
        setPickedTicket(submitted);
        setView("track");
        void c.refresh();
      }
      return;
    }
    if (view === "track") {
      if (d === "*") {
        setPickedTicket(null);
        setTrackRef("");
        setView("call");
        return;
      }
      if (d === "#") {
        lookupRef(trackRef);
        return;
      }
      if (!recentCases.length && d === "1") {
        setView("call");
        return;
      }
      const idx = Number(d) - 1;
      if (idx >= 0 && idx < recentCases.length) {
        setWarning("");
        setPickedTicket(recentCases[idx]);
      }
      return;
    }
    if (d === "*") {
      if (padMode !== "choice") setInput((prev) => prev.slice(0, -1));
      return;
    }
    if (d === "#") {
      if (input.trim()) void submit(input);
      return;
    }
    if (state.step === "summary" && (d === "1" || d === "2" || d === "3")) {
      void submit(d);
      return;
    }
    if (state.step === "who" && d === "3") {
      void submit("3");
      return;
    }
    if (padMode === "choice") {
      if (padLabels[d]) void submit(d);
      return;
    }
    if (padMode === "example" && padLabels[d]) {
      void submit(padLabels[d]);
      return;
    }
    if (padMode === "number") {
      setInput((prev) => (prev + d).slice(0, 7));
    }
  }

  async function toggleMic() {
    if (recording && recRef.current) {
      recRef.current.stop();
      return;
    }
    if (!c.online) {
      setWarning(t.voice);
      return;
    }
    if (!consented.current) {
      if (!confirm(t.consent)) return;
      consented.current = true;
    }
    stopIvr();
    setWarning("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream, { mimeType: "audio/webm" });
      recRef.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        recRef.current = null;
        if (!active.current || !chunks.length) return;
        setBusy(true);
        try {
          const file = new Blob(chunks, { type: "audio/webm" });
          const heard = await c.transcribeAnswer(
            file,
            state.step === "language" ? undefined : state.lang,
            state.step === "problem",
          );
          if (!active.current) return;
          const text = heard.transcript.trim();
          setInput(text);
          setWarning(text ? t.edit : t.voice);
        } catch {
          if (active.current) setWarning(t.voice);
        } finally {
          if (active.current) setBusy(false);
        }
      };
      rec.start();
      setRecording(true);
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 28000);
    } catch {
      setWarning(t.voice);
    }
  }

  const duration = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");

  return (
    <div
      className="shade helplineShade"
      role="presentation"
      onClick={() => {
        stopIvr();
        onClose();
      }}
    >
      <article
        className="helplineModal"
        role="dialog"
        aria-modal="true"
        aria-label={t.title}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="helplineHead">
          <div>
            <h3>{t.title}</h3>
            <small className="helplineBanner">{t.banner}</small>
          </div>
          <button
            type="button"
            className="iconBtn"
            aria-label={t.close}
            onClick={() => {
              stopIvr();
              onClose();
            }}
          >
            <X />
          </button>
        </header>

        <div className="helplineMeta">
          <strong className="helplineNumber">1800-000-1234</strong>
          {phase !== "idle" && (
            <span className="helplineStatus">
              {phase === "ring"
                ? "◌ " + t.ring
                : "● " + t.connected + " · " + duration}
            </span>
          )}
          <small className="muted">
            {t.owner} · {account}
          </small>
        </div>

        {phase === "idle" ? (
          <div className="helplineIdle">
            <p>{t.help}</p>
            <button
              type="button"
              className="primary"
              onClick={() => setPhase("ring")}
            >
              <Phone /> {t.call}
            </button>
          </div>
        ) : (
          phase === "connected" && (
            <div className="helplineBody">
              <div className="helplinePrompt">
                <div className="row wrap">
                  <strong className="grow">CivicResolve</strong>
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={voiceOn}
                    onClick={() => {
                      if (voiceOn) stopIvr();
                      setVoiceOn(!voiceOn);
                    }}
                  >
                    <Volume2 /> {voiceOn ? t.unmuted : t.muted}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || recording}
                    onClick={replay}
                  >
                    {t.listen}
                  </button>
                </div>
                <p aria-live="polite">{prompt}</p>
                {view === "call" && spoken && state.step !== "summary" && (
                  <small className="muted">
                    {t.reply}: {spoken}
                  </small>
                )}
              </div>

              {view === "submitted" && submitted && (
                <div className="helplineReceipt" role="status">
                  <div className="row wrap">
                    <span className="badge">
                      <Check /> {t.submittedTitle}
                    </span>
                    <span className="badge">{helplineBadge(state.lang)}</span>
                  </div>
                  <strong className="helplineRef" dir="ltr">
                    {submitted.ref}
                  </strong>
                  <small className="muted">
                    {categoryText(submitted.category, state.lang)} ·{" "}
                    {talukaName(submitted.zone, state.lang)} ·{" "}
                    {statusLabel(submitted.state, state.lang)}
                  </small>
                  {submitted.deadline && (
                    <small className="muted">
                      {t.deadline}: {localDate(state.lang, submitted.deadline)}
                    </small>
                  )}
                  <div className="row wrap">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        stopIvr();
                        onOpenHistory(submitted.chat, state.lang);
                      }}
                    >
                      {t.openHistory}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(submitted.ref)
                          .then(() => setCopied(true))
                          .catch(() => {});
                      }}
                    >
                      <Copy /> {copied ? t.copied : t.copyRef}
                    </button>
                  </div>
                </div>
              )}

              {view === "track" && (
                <div className="helplineTrack">
                  <div className="row wrap">
                    <input
                      ref={inputRef}
                      className="grow"
                      aria-label={t.trackTitle}
                      placeholder={t.trackPlaceholder}
                      value={trackRef}
                      onChange={(e) => setTrackRef(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") lookupRef(trackRef);
                      }}
                    />
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => lookupRef(trackRef)}
                    >
                      <Search /> {t.track}
                    </button>
                  </div>
                  {!recentCases.length ? (
                    <small className="muted">{t.noCases}</small>
                  ) : (
                    <div className="helplineList">
                      {recentCases.map((item, i) => (
                        <button
                          key={item.ref}
                          type="button"
                          className={
                            "helplineCaseRow" +
                            (pickedTicket?.ref === item.ref ? " selected" : "")
                          }
                          onClick={() => {
                            setWarning("");
                            setPickedTicket(item);
                          }}
                        >
                          <span className="dialIndex">{i + 1}</span>
                          <div className="grow">
                            <strong>{item.ref}</strong>
                            <small>
                              {helplineChats.has(item.chat) && (
                                <em className="historyTag">
                                  {helplineBadge(state.lang)}
                                </em>
                              )}{" "}
                              {talukaName(item.zone, state.lang)} ·{" "}
                              {statusLabel(item.state, state.lang)}
                            </small>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {pickedTicket && (
                    <div className="helplineReceipt">
                      <strong dir="ltr">{pickedTicket.ref}</strong>
                      <small className="muted">
                        {categoryText(pickedTicket.category, state.lang)} ·{" "}
                        {talukaName(pickedTicket.zone, state.lang)} ·{" "}
                        {statusLabel(pickedTicket.state, state.lang)}
                      </small>
                      {pickedTicket.deadline && (
                        <small className="muted">
                          {t.deadline}:{" "}
                          {localDate(state.lang, pickedTicket.deadline)}
                        </small>
                      )}
                      <button
                        type="button"
                        className="primary"
                        onClick={() => {
                          stopIvr();
                          onOpenHistory(pickedTicket.chat, state.lang);
                        }}
                      >
                        {t.openHistory}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {view === "call" && state.step === "name" && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                  />
                  <span>
                    {t.agree} ({account})
                  </span>
                </label>
              )}

              {view === "call" && (
                <div className="row wrap">
                  <input
                    ref={inputRef}
                    className="grow"
                    aria-label={t.reply}
                    placeholder={t.reply}
                    disabled={busy || recording}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      setWarning("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void submit(input);
                    }}
                    maxLength={1500}
                  />
                  <button
                    type="button"
                    className="primary"
                    disabled={!input.trim() || blocked}
                    onClick={() => void submit(input)}
                  >
                    {t.next}
                  </button>
                </div>
              )}

              {(warning || busy) && (
                <small className="helplineWarn" role="status">
                  {busy ? t.wait : warning}
                </small>
              )}

              {keypadOpen && (
                <div className="dialPadWrap">
                  <div className="dialPadHint">{padHint}</div>
                  <div className="dialPad" role="group" aria-label={t.keys}>
                    {DTMF_KEYS.map((d) => {
                      const sub =
                        padLabels[d] ??
                        (d === "*" ? "⌫" : d === "#" ? "↵" : "");
                      const activeKey =
                        view === "submitted"
                          ? d === "1" || d === "2" || d === "3"
                          : view === "track"
                            ? d === "*"
                              ? true
                              : d === "#"
                                ? trackRef.trim().length > 0
                                : !!padLabels[d]
                            : d === "*"
                              ? padMode !== "choice" && input.length > 0
                              : d === "#"
                                ? input.trim().length > 0
                                : padMode === "number"
                                  ? true
                                  : !!padLabels[d];
                      const disabledKey = blocked || !activeKey;
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={disabledKey}
                          aria-label={sub ? `${d} ${sub}` : d}
                          className={
                            "dialKey" +
                            (activeKey &&
                            (view !== "call" || padMode !== "number")
                              ? " active"
                              : "") +
                            (pressedKey === d ? " pressed" : "")
                          }
                          onClick={() => dialKey(d)}
                        >
                          <strong>{d}</strong>
                          {sub && <small>{sub}</small>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <footer className="helplineFoot">
                {view === "call" && (
                  <button
                    type="button"
                    className={recording ? "danger" : "secondary"}
                    disabled={busy || needsOwner}
                    onClick={() => void toggleMic()}
                  >
                    {recording ? <Square /> : <Mic />}
                    {recording ? t.stop : t.mic}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || recording}
                  onClick={() => {
                    stopIvr();
                    setWarning("");
                    if (view === "track") {
                      setPickedTicket(null);
                      setView("call");
                    } else {
                      setPickedTicket(null);
                      setView("track");
                      void c.refresh();
                    }
                  }}
                >
                  <Search /> {view === "track" ? t.back : t.track}
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-pressed={keypadOpen}
                  onClick={() => setKeypadOpen(!keypadOpen)}
                >
                  {t.keys}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || recording}
                  onClick={resetCall}
                >
                  <RotateCcw /> {t.reset}
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    stopIvr();
                    onClose();
                  }}
                >
                  <PhoneOff /> {t.end}
                </button>
              </footer>
            </div>
          )
        )}

        {phase === "ring" && (
          <footer className="helplineFoot">
            <button
              type="button"
              className="danger"
              onClick={() => {
                stopIvr();
                onClose();
              }}
            >
              <PhoneOff /> {t.end}
            </button>
          </footer>
        )}
      </article>
    </div>
  );
}
