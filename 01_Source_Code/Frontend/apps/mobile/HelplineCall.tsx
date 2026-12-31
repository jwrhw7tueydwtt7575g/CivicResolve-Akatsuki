import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import {
  talukaName,
  nandedTalukas,
  statusLabel,
  categoryText,
  localDate,
  teal,
  type Locale,
} from "@civic/design";
import { randomUUID } from "expo-crypto";
import type { Client, Chat, Ticket } from "@civic/contracts";
import {
  answer,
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
} from "./helpline";
import {
  finishCapture,
  startCapture,
  speakText,
  stopSpeaking,
  type Recorder,
} from "./voice";

const copy = {
  en: {
    call: "Call",
    end: "End Call",
    ring: "Ringing…",
    connected: "Connected",
    help: "Synthetic data only. For assisted calls, sign in as the person being helped. They own the report and decide closure.",
    owner: "Complaint owner",
    agree: "This account belongs to the person I’m helping.",
    reply: "Your answer",
    next: "Next",
    mic: "Tap to speak",
    stop: "Stop recording",
    keys: "Keypad",
    invalid: "Check your answer or choose an example.",
    fail: "Could not connect. Check your connection and try again.",
    voice: "Voice unavailable. Type or choose an answer.",
    consent:
      "Send this answer to the configured speech service for transcription? Use synthetic speech only. Audio is not saved in your chat.",
    cancel: "Cancel",
    listen: "Replay",
    wait: "Please wait…",
    edit: "Check the transcript, then tap Next.",
    rest: "Start over",
    track: "Track",
    back: "Back",
    trackKey: "Track complaint",
    submittedTitle: "Complaint submitted",
    openHistory: "Open in History",
    newCall: "New call",
    trackTitle: "Track complaints",
    trackHint: "Dial 1–3 for recent cases, or enter a CR reference",
    noCases: "No submitted complaints yet.",
    notFound: "No complaint found for that reference.",
    deadline: "Deadline",
    submitHint: "1 Submit · 2 Review draft · 3 Edit problem",
    doneHint: "1 History · 2 New call · 3 Track all",
  },
  mr: {
    call: "कॉल करा",
    end: "कॉल बंद करा",
    ring: "रिंग वाजत आहे…",
    connected: "कॉल जोडला",
    help: "फक्त काल्पनिक माहिती वापरा. मदत घेत असलेल्या व्यक्तीच्याच खात्यातून कॉल करा. तक्रार बंद करण्याचा निर्णय त्यांचाच आहे.",
    owner: "तक्रारदाराचे खाते",
    agree: "हे खाते मी ज्यांना मदत करत आहे त्यांचे आहे.",
    reply: "तुमचे उत्तर",
    next: "पुढे",
    mic: "बोलण्यासाठी दाबा",
    stop: "रेकॉर्डिंग थांबवा",
    keys: "कीपॅड",
    invalid: "उत्तर तपासा किंवा उदाहरण निवडा.",
    fail: "जोडणी तपासा आणि पुन्हा प्रयत्न करा.",
    voice: "आवाज उपलब्ध नाही. उत्तर लिहा किंवा निवडा.",
    consent:
      "या उत्तराचे लिखाण करण्यासाठी ते आवाज सेवेकडे पाठवायचे का? काल्पनिक माहिती वापरा. ध्वनी चॅटमध्ये साठवला जात नाही.",
    cancel: "रद्द करा",
    listen: "पुन्हा ऐका",
    wait: "कृपया थांबा…",
    edit: "लिखाण तपासा आणि पुढे दाबा.",
    rest: "पुन्हा सुरू करा",
    track: "स्थिती पहा",
    back: "मागे",
    trackKey: "स्थिती पहा",
    submittedTitle: "तक्रार नोंदवली गेली",
    openHistory: "इतिहासात पहा",
    newCall: "नवीन कॉल",
    trackTitle: "तक्रारींची स्थिती",
    trackHint: "अलीकडील तक्रारीसाठी १–३ दाबा किंवा CR क्रमांक टाका",
    noCases: "अद्याप कोणतीही नोंदवलेली तक्रार नाही.",
    notFound: "या क्रमांकाची तक्रार सापडली नाही.",
    deadline: "अंतिम मुदत",
    submitHint: "१ पाठवा · २ मसुदा तपासा · ३ समस्या बदला",
    doneHint: "१ इतिहास · २ नवीन कॉल · ३ सर्व तक्रारी",
  },
  hi: {
    call: "कॉल करें",
    end: "कॉल समाप्त करें",
    ring: "घंटी बज रही है…",
    connected: "कॉल जुड़ गई",
    help: "केवल काल्पनिक जानकारी दें। मदद पाने वाले व्यक्ति के खाते से कॉल करें। शिकायत बंद करने का निर्णय उन्हीं का है।",
    owner: "शिकायतकर्ता का खाता",
    agree: "यह खाता उसी व्यक्ति का है जिसकी मैं मदद कर रहा हूँ।",
    reply: "आपका जवाब",
    next: "आगे",
    mic: "बोलने के लिए दबाएँ",
    stop: "रिकॉर्डिंग रोकें",
    keys: "कीपैड",
    invalid: "जवाब जाँचें या उदाहरण चुनें।",
    fail: "कनेक्शन जाँचें और फिर प्रयास करें।",
    voice: "आवाज उपलब्ध नहीं है। उत्तर लिखें या चुनें।",
    consent:
      "लिखने के लिए यह जवाब वॉइस सेवा को भेजें? केवल काल्पनिक जानकारी दें। ऑडियो चैट में नहीं रखा जाता।",
    cancel: "रद्द करें",
    listen: "फिर सुनें",
    wait: "कृपया रुकें…",
    edit: "लिखा हुआ जवाब जाँचें और आगे दबाएँ।",
    rest: "दोबारा शुरू करें",
    track: "स्थिति देखें",
    back: "वापस",
    trackKey: "स्थिति देखें",
    submittedTitle: "शिकायत दर्ज हो गई",
    openHistory: "इतिहास में खोलें",
    newCall: "नई कॉल",
    trackTitle: "शिकायत स्थिति",
    trackHint: "हाल की शिकायत के लिए 1–3 दबाएँ या CR नंबर डालें",
    noCases: "अभी कोई दर्ज शिकायत नहीं है।",
    notFound: "इस नंबर की कोई शिकायत नहीं मिली।",
    deadline: "समय सीमा",
    submitHint: "1 जमा करें · 2 मसौदा जाँचें · 3 समस्या बदलें",
    doneHint: "1 इतिहास · 2 नई कॉल · 3 सभी शिकायतें",
  },
};

type Props = {
  c: Client;
  lang: Locale;
  recorder: Recorder;
  close: () => void;
  review: (lang: Locale) => void;
  openCase: (chat: string, lang: Locale) => void;
};
function Action({
  title,
  press,
  primary = false,
  disabled = false,
}: {
  title: string;
  press: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        s.action,
        primary && s.primary,
        { opacity: disabled ? 0.48 : pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={[s.label, primary && s.white]}>{title}</Text>
    </Pressable>
  );
}
export function HelplineCall({
  c,
  lang,
  recorder,
  close,
  review,
  openCase,
}: Props) {
  const [phase, setPhase] = useState<"idle" | "ring" | "connected">("idle");
  const [view, setView] = useState<"call" | "submitted" | "track">("call");
  const [seconds, tick] = useState(0);
  const [state, set] = useState(() => initialCall(lang));
  const [input, type] = useState("");
  const [trackRef, setTrackRef] = useState("");
  const [picked, setPicked] = useState<Ticket | null>(null);
  const [submitted, setSubmitted] = useState<Ticket | null>(null);
  const [warning, warn] = useState("");
  const [keypad, keys] = useState(true);
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [accepted, accept] = useState(false);
  const [spoken, caption] = useState("");
  const [recording, record] = useState(false);
  const [busy, wait] = useState(false);
  const [safe, preview] = useState({ problem: "", locality: "" });
  const active = useRef(true),
    capturing = useRef(false),
    processing = useRef(false),
    pendingDraft = useRef<Chat | null>(null),
    pendingOp = useRef<string | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consent = useRef(false);
  const t = copy[state.lang],
    q = question(state);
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
        ? picked
          ? `${picked.ref} · ${statusLabel(picked.state, state.lang)} · ${talukaName(picked.zone, state.lang)}`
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
  const padHintText =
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
        ? picked
          ? `${picked.ref.replace(/^CR-/, "C R ")}. ${statusLabel(picked.state, state.lang)}. ${talukaName(picked.zone, state.lang)}.`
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
  function cleanup() {
    active.current = false;
    stopSpeaking();
    if (timer.current) clearTimeout(timer.current);
    if (capturing.current) {
      capturing.current = false;
      void finishCapture(recorder).catch(() => {});
    }
  }
  function end() {
    cleanup();
    close();
  }
  useEffect(() => {
    active.current = true;
    stopSpeaking();
    const sub = AppState.addEventListener("change", (mode) => {
      if (mode !== "active") {
        stopSpeaking();
        if (capturing.current) end();
      }
    });
    return () => {
      sub.remove();
      cleanup();
    };
  }, []);
  useEffect(() => {
    if (phase === "ring") {
      const ring = setTimeout(() => setPhase("connected"), 2000);
      return () => clearTimeout(ring);
    }
    if (phase === "connected") {
      const at = Date.now();
      const clock = setInterval(
        () => tick(Math.floor((Date.now() - at) / 1000)),
        1000,
      );
      return () => clearInterval(clock);
    }
  }, [phase]);
  function replay() {
    void speakText(voiceText, state.lang, true);
  }
  useEffect(() => {
    if (phase === "connected") replay();
  }, [phase, voiceText, state.lang]);
  function lock(value: boolean) {
    processing.current = value;
    wait(value);
  }
  function resetCall() {
    stopSpeaking();
    pendingDraft.current = null;
    pendingOp.current = null;
    setView("call");
    setSubmitted(null);
    setPicked(null);
    setTrackRef("");
    set(initialCall(state.lang));
    caption("");
    warn("");
    type("");
    accept(false);
    keys(true);
  }
  async function finalizeDraft(submitNow: boolean) {
    if (processing.current || !active.current) return;
    Keyboard.dismiss();
    stopSpeaking();
    warn("");
    lock(true);
    try {
      const entry =
        pendingDraft.current ??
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
      pendingDraft.current = entry;
      if (!active.current) return;
      if (!submitNow || entry.draft.missing?.length) {
        cleanup();
        c.openCallDraft(entry);
        await c.refresh();
        review(state.lang);
        return;
      }
      const op = pendingOp.current ?? randomUUID();
      pendingOp.current = op;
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
      pendingDraft.current = null;
      pendingOp.current = null;
      setSubmitted(receipt);
      setView("submitted");
      keys(true);
    } catch {
      if (active.current) warn(t.fail);
    } finally {
      if (active.current) lock(false);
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
      setPicked(null);
      warn(t.notFound);
      return;
    }
    warn("");
    setPicked(found);
  }
  async function submit(value: string) {
    if (blocked || processing.current || !active.current) return;
    if (view === "call" && state.step === "who" && value.trim() === "3") {
      stopSpeaking();
      warn("");
      setPicked(null);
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
        stopSpeaking();
        pendingDraft.current = null;
        pendingOp.current = null;
        warn("");
        type("");
        set({ ...state, step: "problem" });
        return;
      }
    }
    const next = answer(state, value, nandedTalukas);
    if (!next) {
      warn(t.invalid);
      return;
    }
    Keyboard.dismiss();
    stopSpeaking();
    warn("");
    lock(true);
    try {
      if (next === "review") {
        lock(false);
        await finalizeDraft(true);
        return;
      }
      if (next.step === "summary") {
        const text = await c.request<{ problem: string; locality: string }>(
          "helpline/preview",
          { problem: next.problem, locality: next.locality },
        );
        if (!active.current) return;
        preview(text);
      }
      pendingDraft.current = null;
      pendingOp.current = null;
      caption(value);
      type("");
      set(next);
      if (keypadMode(next) !== "text") keys(true);
    } catch {
      if (active.current) warn(t.fail);
    } finally {
      if (active.current) lock(false);
    }
  }
  async function finish() {
    if (!capturing.current) return;
    capturing.current = false;
    if (timer.current) clearTimeout(timer.current);
    lock(true);
    record(false);
    try {
      await finishCapture(recorder, async (file) => {
        if (!active.current) return;
        const heard = await c.transcribeAnswer(
          file,
          state.step === "language" ? undefined : state.lang,
          state.step === "problem",
        );
        if (!active.current) return;
        const text = heard.transcript.trim();
        type(text);
        warn(text ? t.edit : t.voice);
      });
    } catch {
      if (active.current) warn(t.voice);
    } finally {
      if (active.current) lock(false);
    }
  }
  async function begin() {
    if (processing.current || !active.current) return;
    lock(true);
    stopSpeaking();
    warn("");
    keys(false);
    try {
      await startCapture(recorder, 30);
      if (!active.current) {
        await finishCapture(recorder);
        return;
      }
      capturing.current = true;
      record(true);
      timer.current = setTimeout(() => void finish(), 28000);
    } catch {
      if (active.current) warn(t.voice);
    } finally {
      if (active.current) lock(false);
    }
  }
  function mic() {
    if (recording) {
      void finish();
      return;
    }
    if (!c.online) {
      warn(t.voice);
      return;
    }
    if (consent.current) {
      void begin();
      return;
    }
    stopSpeaking();
    Alert.alert(t.mic, t.consent, [
      { text: t.cancel },
      {
        text: t.mic,
        onPress: () => {
          consent.current = true;
          void begin();
        },
      },
    ]);
  }
  function dialKey(d: string) {
    if (blocked) return;
    setPressedKey(d);
    setTimeout(() => setPressedKey((cur) => (cur === d ? null : cur)), 180);
    if (view === "submitted" && submitted) {
      if (d === "1") {
        cleanup();
        openCase(submitted.chat, state.lang);
      } else if (d === "2") {
        resetCall();
      } else if (d === "3") {
        stopSpeaking();
        setPicked(submitted);
        setView("track");
        void c.refresh();
      }
      return;
    }
    if (view === "track") {
      if (d === "*") {
        setPicked(null);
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
        warn("");
        setPicked(recentCases[idx]);
      }
      return;
    }
    if (d === "*") {
      if (padMode !== "choice") type(input.slice(0, -1));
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
      type((input + d).slice(0, 7));
    }
  }
  const duration = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (
    <Modal visible animationType="slide" onRequestClose={end}>
      <SafeAreaView style={s.page}>
        <View style={s.top}>
          <Text style={s.title}>Helpline Call (Demo)</Text>
          <Text style={s.banner}>Simulation - no real call is made</Text>
        </View>
        <KeyboardAvoidingView
          style={s.fill}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}
          >
            <View style={s.center}>
              {phase !== "connected" && (
                <View style={s.phone}>
                  <Svg width={39} height={39} viewBox="0 0 24 24">
                    <Path
                      fill="none"
                      stroke={teal}
                      strokeWidth={1.8}
                      d="M6 3H4Q2 3 3 8Q6 19 17 21Q21 22 21 19V16L16 14L14 16Q10 14 8 10L10 8L8 3Z"
                    />
                  </Svg>
                </View>
              )}
              <Text style={s.number}>1800-000-1234 (demo only)</Text>
              {phase !== "idle" && (
                <Text style={s.status}>
                  {phase === "ring"
                    ? "◌  " + t.ring
                    : "●  " + t.connected + "  ·  " + duration}
                </Text>
              )}
              <Text style={s.muted}>
                {t.owner} · {account}
              </Text>
            </View>
            {phase === "idle" ? (
              <>
                <Text style={s.info}>{t.help}</Text>
                <Action title={t.call} primary press={() => setPhase("ring")} />
              </>
            ) : (
              phase === "connected" && (
                <>
                  <View style={s.card}>
                    <View style={s.row}>
                      <Text style={[s.label, s.fill]}>CivicResolve</Text>
                      <Action
                        title={t.listen}
                        disabled={busy || recording}
                        press={replay}
                      />
                    </View>
                    <Text accessibilityLiveRegion="polite" style={s.prompt}>
                      {prompt}
                    </Text>
                    {!!spoken &&
                      view === "call" &&
                      state.step !== "summary" && (
                        <Text numberOfLines={2} style={s.muted}>
                          {t.reply} · {spoken}
                        </Text>
                      )}
                  </View>
                  {view === "submitted" && submitted && (
                    <View style={s.card}>
                      <Text style={s.label}>
                        {t.submittedTitle} · {helplineBadge(state.lang)}
                      </Text>
                      <Text style={s.number}>{submitted.ref}</Text>
                      <Text style={s.muted}>
                        {categoryText(submitted.category, state.lang)} ·{" "}
                        {talukaName(submitted.zone, state.lang)} ·{" "}
                        {statusLabel(submitted.state, state.lang)}
                      </Text>
                      {!!submitted.deadline && (
                        <Text style={s.muted}>
                          {t.deadline}:{" "}
                          {localDate(state.lang, submitted.deadline)}
                        </Text>
                      )}
                      <Action
                        primary
                        title={t.openHistory}
                        press={() => {
                          cleanup();
                          openCase(submitted.chat, state.lang);
                        }}
                      />
                    </View>
                  )}
                  {view === "track" && (
                    <View style={s.card}>
                      <View style={s.row}>
                        <TextInput
                          style={s.input}
                          accessibilityLabel={t.trackTitle}
                          placeholder="CR-..."
                          value={trackRef}
                          onChangeText={setTrackRef}
                          onSubmitEditing={() => lookupRef(trackRef)}
                        />
                        <Action
                          title={t.track}
                          press={() => lookupRef(trackRef)}
                        />
                      </View>
                      {!recentCases.length ? (
                        <Text style={s.muted}>{t.noCases}</Text>
                      ) : (
                        recentCases.map((item, i) => (
                          <Action
                            key={item.ref}
                            primary={picked?.ref === item.ref}
                            title={`${i + 1} · ${item.ref.slice(-6)} · ${
                              helplineChats.has(item.chat)
                                ? helplineBadge(state.lang) + " · "
                                : ""
                            }${statusLabel(item.state, state.lang)}`}
                            press={() => {
                              warn("");
                              setPicked(item);
                            }}
                          />
                        ))
                      )}
                      {picked && (
                        <Action
                          primary
                          title={`${t.openHistory} (${picked.ref.slice(-6)})`}
                          press={() => {
                            cleanup();
                            openCase(picked.chat, state.lang);
                          }}
                        />
                      )}
                    </View>
                  )}
                  {view === "call" && state.step === "name" && (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: accepted }}
                      onPress={() => accept(!accepted)}
                      style={s.action}
                    >
                      <Text style={s.label}>
                        {accepted ? "☑ " : "☐ "}
                        {t.agree} ({account})
                      </Text>
                    </Pressable>
                  )}
                  {view === "call" && (
                    <View style={s.row}>
                      <TextInput
                        style={s.input}
                        editable={!busy && !recording}
                        accessibilityLabel={t.reply}
                        placeholder={t.reply}
                        value={input}
                        onChangeText={(v) => {
                          type(v);
                          warn("");
                        }}
                        onSubmitEditing={() => void submit(input)}
                        maxLength={1500}
                      />
                      <Action
                        primary
                        disabled={!input.trim() || blocked}
                        title={t.next}
                        press={() => void submit(input)}
                      />
                    </View>
                  )}
                  {(!!warning || busy) && (
                    <Text accessibilityLiveRegion="polite" style={s.info}>
                      {busy ? t.wait : warning}
                    </Text>
                  )}
                  {keypad && (
                    <View style={s.padWrap}>
                      <Text style={s.padHint}>{padHintText}</Text>
                      <View style={s.keys}>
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
                            <Pressable
                              key={d}
                              disabled={disabledKey}
                              accessibilityRole="button"
                              accessibilityLabel={sub ? `${d} ${sub}` : d}
                              style={[
                                s.key,
                                activeKey &&
                                  (view !== "call" || padMode !== "number") &&
                                  s.keyActive,
                                pressedKey === d && s.keyPressed,
                                disabledKey && s.keyDim,
                              ]}
                              onPress={() => dialKey(d)}
                            >
                              <Text
                                style={[
                                  s.number,
                                  activeKey &&
                                    (view !== "call" || padMode !== "number") &&
                                    s.keyActiveText,
                                ]}
                              >
                                {d}
                              </Text>
                              {!!sub && (
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    s.keySub,
                                    activeKey &&
                                      (view !== "call" ||
                                        padMode !== "number") &&
                                      s.keyActiveText,
                                  ]}
                                >
                                  {sub}
                                </Text>
                              )}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}
                  <View style={s.row}>
                    <Action
                      disabled={recording || busy}
                      title={view === "track" ? t.back : t.track}
                      press={() => {
                        stopSpeaking();
                        warn("");
                        setPicked(null);
                        if (view === "track") setView("call");
                        else {
                          setView("track");
                          void c.refresh();
                        }
                      }}
                    />
                    <Action
                      disabled={recording || busy}
                      title={t.rest}
                      press={resetCall}
                    />
                  </View>
                </>
              )
            )}
          </ScrollView>
          {phase !== "idle" && (
            <View style={s.footer}>
              {phase === "connected" && (
                <View style={s.controls}>
                  <Pressable
                    disabled={busy || needsOwner}
                    accessibilityRole="button"
                    accessibilityLabel={recording ? t.stop : t.mic}
                    onPress={mic}
                    style={[
                      s.mic,
                      recording && s.end,
                      (busy || needsOwner) && { opacity: 0.45 },
                    ]}
                  >
                    <Svg width={34} height={34} viewBox="0 0 24 24">
                      <Path
                        d={
                          recording
                            ? "M6 6H18V18H6Z"
                            : "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6"
                        }
                        stroke="white"
                        fill={recording ? "white" : "none"}
                        strokeWidth={1.8}
                      />
                    </Svg>
                  </Pressable>
                  <Text style={[s.label, s.fill]}>
                    {recording ? t.stop : t.mic}
                  </Text>
                  <Action
                    disabled={busy || recording}
                    title={t.keys}
                    primary={keypad}
                    press={() => {
                      Keyboard.dismiss();
                      keys(!keypad);
                    }}
                  />
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={end}
                style={[s.action, s.end]}
              >
                <Text style={[s.label, s.white]}>{t.end}</Text>
              </Pressable>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f8faf7" },
  fill: { flex: 1 },
  top: { padding: 14, gap: 10, backgroundColor: "white" },
  title: {
    fontWeight: "700",
    fontSize: 21,
    color: "#103f42",
    textAlign: "center",
  },
  banner: {
    textAlign: "center",
    backgroundColor: "#fff0d8",
    color: "#78420e",
    padding: 8,
    fontWeight: "600",
    borderRadius: 10,
  },
  content: { flexGrow: 1, padding: 16, gap: 12 },
  center: { alignItems: "center", gap: 5 },
  phone: {
    padding: 22,
    borderRadius: 60,
    backgroundColor: "#ddf1eb",
    marginVertical: 22,
  },
  number: {
    fontSize: 18,
    fontWeight: "700",
    color: "#153c3c",
    textAlign: "center",
  },
  status: {
    fontSize: 16,
    fontWeight: "600",
    color: teal,
    fontVariant: ["tabular-nums"],
  },
  muted: { color: "#526765", fontSize: 14, lineHeight: 20 },
  info: { color: "#344e4a", fontSize: 16, lineHeight: 23 },
  card: {
    borderRadius: 20,
    backgroundColor: "white",
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#dce8e5",
  },
  prompt: { fontWeight: "600", fontSize: 19, lineHeight: 28, color: "#143735" },
  row: { flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" },
  input: {
    flex: 1,
    minWidth: 110,
    minHeight: 48,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "white",
    borderColor: "#adcbc6",
    borderWidth: 1,
    color: "#163738",
  },
  action: {
    minHeight: 46,
    maxWidth: "100%",
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 14,
    justifyContent: "center",
    backgroundColor: "#e0eeeb",
  },
  primary: { backgroundColor: teal },
  label: { fontSize: 15, fontWeight: "600", color: "#114c46" },
  white: { color: "white", textAlign: "center" },
  padWrap: {
    gap: 8,
    padding: 10,
    borderRadius: 18,
    backgroundColor: "#eef5f3",
    borderWidth: 1,
    borderColor: "#d2e5df",
  },
  padHint: {
    fontSize: 13,
    fontWeight: "600",
    color: "#114c46",
    textAlign: "center",
  },
  keys: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  key: {
    width: "31%",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#dce8e5",
    minHeight: 58,
  },
  keyActive: {
    backgroundColor: "#dff6ef",
    borderColor: teal,
    borderWidth: 1.5,
  },
  keyPressed: {
    backgroundColor: "#bfeadf",
  },
  keyDim: {
    opacity: 0.42,
  },
  keyActiveText: {
    color: teal,
  },
  keySub: {
    fontSize: 11,
    fontWeight: "600",
    color: "#526765",
    marginTop: 2,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    backgroundColor: "white",
    borderTopWidth: 1,
    borderColor: "#dce8e5",
  },
  controls: { flexDirection: "row", alignItems: "center", gap: 12 },
  mic: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: teal,
    alignItems: "center",
    justifyContent: "center",
  },
  end: { backgroundColor: "#b12a35" },
});
