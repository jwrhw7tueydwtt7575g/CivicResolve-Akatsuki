import { MobileScan, MobileImpact } from "../Signals";
import {
  signalLabels,
  scanText,
  newsLabel,
  reportLabels,
  useImpact,
  useChatTeams,
  type PhotoCheck,
} from "@civic/contracts";
import { Lab, Assisted, PolicyCase } from "../Lab";
import { OfficerMap, CompletionCard, StaffProof } from "../OfficerMap";
import { AdminPanel, RoutingPanel } from "../AdminPanel";
import { Chip, CivicMap } from "../CivicMap";
import { tagLabel, areaMarkers, coordinates } from "@civic/design/useMap";
import { StreetLayer } from "../StreetLayer";
import { AreaChart } from "../Charts";
import * as Linking from "expo-linking";
import {
  draftChecks,
  useProof,
  usePeerReference,
  useCivicBalance,
  useCommunity,
  useAdminWorkspace,
  usePassport,
  useDelay,
  delayReasons,
  useMatch,
  useTracker,
  useTelegram,
  trackingTarget,
  trackingLink,
  trackingQR,
  notificationKind,
  risk,
  radarColor,
} from "@civic/contracts";
import Svg, {
  SvgXml,
  Image as MapPhoto,
  G,
  Path,
  Circle,
  Text as Caption,
  Line,
} from "react-native-svg";
import {
  homeActions,
  journey as j,
  communityText,
  delayText,
  reviewNotes,
  passportView,
  radarText,
  legend,
  signInError,
  referenceError,
  milestone,
  localDate,
  validPin,
  mapCopy,
  mapFrame,
  pinControls,
  needsAreaPin,
  attribution,
  pinPath,
  statusLabel,
  localizeError,
  quickChips,
  voiceLabel,
  categoryText,
  urgencyText,
  urgencyNote,
  changedSlots,
  draftCompletion,
  zoneText,
  intakeLabelSet,
  modeLabel,
} from "@civic/design";
import {
  Image,
  Alert,
  AppState,
  Share,
  FlatList,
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
import { useState, useRef, useEffect } from "react";
import {
  labels,
  threadLabels,
  welcome,
  Locale,
  teal,
  nandedTalukas,
  talukaName,
} from "@civic/design";
import type {
  Activity,
  CallbackContact,
  CaseThreadState,
  Draft,
  RegionalAdvisory,
  Ticket,
} from "@civic/contracts";
import {
  conversationEvents,
  historyNote,
  activeUpdates,
} from "../conversation";
import { Client, fields, useChat } from "@civic/contracts";
import {
  randomUUID,
  digest,
  digestStringAsync,
  CryptoDigestAlgorithm,
} from "expo-crypto";
import {
  useAudioRecorder,
  RecordingPresets,
  useAudioRecorderState,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import * as Photos from "expo-image-picker";

import { speakText, stopSpeaking, startCapture, finishCapture } from "../voice";
import { HelplineCall } from "../HelplineCall";
import { helplineBadge } from "../helpline";
import {
  AppendCard,
  LiveProgressPill,
  NewsPanel,
  PinPicker,
  ChatLocation,
  VisionPanel,
} from "../IntakePanel";
import Animated, {
  FadeIn,
  useReducedMotion,
  withRepeat,
  withTiming,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { vault } from "../app-storage";
const buildEndpoint = (
  process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://10.0.2.2:8741" : "")
).replace(/\/+$/, "");
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f8faf7" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  pad: { padding: 16, gap: 12 },
  heading: { fontSize: 27, fontWeight: "700", color: "#163738" },
  body: { fontSize: 16, color: "#163738", lineHeight: 24 },
  sub: { fontSize: 14, lineHeight: 20, color: "#526765" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
    backgroundColor: "white",
    borderBottomWidth: 1,
    borderColor: "#dce8e5",
  },
  brand: { fontSize: 19, fontWeight: "700", color: "#103f42", flex: 1 },
  tool: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  language: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: "#e5efec",
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  langOption: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
  },
  banner: {
    width: "100%",
    aspectRatio: 2.5,
    borderRadius: 20,
    backgroundColor: "#fff4dc",
  },
  action: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    padding: 13,
    borderWidth: 1,
    borderColor: "#d8e6e2",
    borderRadius: 18,
    backgroundColor: "white",
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  composer: {
    padding: 7,
    gap: 4,
    borderWidth: 1,
    borderColor: "#c1d8d2",
    borderRadius: 22,
    backgroundColor: "white",
  },
  message: {
    color: "#122f32",
    fontSize: 16,
    lineHeight: 22,
    minHeight: 48,
    maxHeight: 110,
    paddingHorizontal: 10,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
  grip: {
    width: 42,
    height: 4,
    alignSelf: "center",
    borderRadius: 2,
    backgroundColor: "#c3d7d2",
    marginTop: 10,
  },
  chipRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  status: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    color: teal,
    fontSize: 13,
    lineHeight: 18,
  },
  fieldLabel: { fontSize: 14, fontWeight: "600", color: "#214543" },
  button: {
    maxWidth: "100%",
    paddingHorizontal: 13,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: "center",
    backgroundColor: "#e0eeeb",
    borderRadius: 14,
  },
  input: {
    padding: 13,
    borderWidth: 1,
    borderColor: "#c6dad5",
    backgroundColor: "white",
    color: "#122f32",
    borderRadius: 14,
    fontSize: 16,
    minHeight: 48,
  },
  card: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#dce8e5",
    gap: 12,
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
    maxWidth: "94%",
    alignSelf: "flex-start",
    backgroundColor: "white",
    borderBottomLeftRadius: 4,
  },
  ownBubble: {
    backgroundColor: "#ddf1eb",
    alignSelf: "flex-end",
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4,
  },
  officerBubble: { borderLeftWidth: 3, borderLeftColor: teal },
  meta: { fontSize: 12, lineHeight: 18, color: "#46615e" },
  note: { alignItems: "center", paddingVertical: 4, gap: 2 },
  orb: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: teal,
    borderWidth: 8,
    borderColor: "#75d9c8",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  sheet: {
    backgroundColor: "#fbfcfa",
    maxHeight: "86%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
});
const paths = {
  bell: "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2 2 0 0 0 4 0",
  history: "M3 6h18M3 12h13M3 18h18",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15",
  news: "M4 4h16v15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 9h8M8 13h8M8 17h4",
  issues:
    "M16 11a3 3 0 1 0-6 0 3 3 0 0 0 6 0M6 20v-1a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1",
  report: "M12 5v14M5 12h14",
  case: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2zM8 11l3 3 5-6",
  policy: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2",
  plus: "M12 5v14M5 12h14",
  next: "M9 6l6 6-6 6",
  photo:
    "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 17l5-5 4 4 3-3 6 6M15 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2",

  send: "M12 20V4M5 11l7-7 7 7",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12",
  close: "M6 6l12 12M18 6L6 18",
};
const accents = {
  case: ["#e4efff", "#285c93"],
  map: ["#fff0d8", "#945515"],
  news: ["#e0f2fe", "#075985"],
  issues: ["#fff3d6", "#92400e"],
  report: ["#ddf6ee", teal],
  policy: ["#ddf6ee", teal],
};
function Icon({
  name,
  color = teal,
}: {
  name: keyof typeof paths;
  color?: string;
}) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
function Tool({
  name,
  label,
  press,
  primary = false,
  disabled = false,
}: {
  name: keyof typeof paths;
  label: string;
  press: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        s.tool,
        {
          backgroundColor: primary ? teal : pressed ? "#e2f3ee" : "transparent",
          opacity: disabled ? 0.46 : pressed ? 0.74 : 1,
        },
      ]}
      onPress={press}
    >
      <Icon name={name} color={primary ? "white" : teal} />
    </Pressable>
  );
}
function Banner() {
  return (
    <View style={s.banner}>
      <Image
        accessible={false}
        resizeMode="cover"
        style={{ width: "100%", height: "100%", borderRadius: 20 }}
        source={require("../../../packages/design/nanded-river.webp")}
      />
    </View>
  );
}
function Button({
  title,
  press,
  primary = false,
  disabled = false,
  label,
}: {
  title: string;
  press: () => void;
  primary?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        s.button,
        primary && { backgroundColor: teal },
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
      onPress={press}
    >
      <Text
        style={{
          color: primary ? "white" : "#114c46",
          fontWeight: "600",
          textAlign: "center",
          fontSize: 15,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
function ComposerSnow() {
  const reduced = useReducedMotion(),
    offset = useSharedValue(0);
  useEffect(() => {
    offset.value = reduced
      ? 0
      : withRepeat(withTiming(32, { duration: 4500 }), -1, false);
  }, [reduced]);
  const fall = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
  }));
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={{ alignItems: "center", overflow: "hidden", height: 26 }}
    >
      {!reduced && (
        <Animated.View
          style={[{ position: "absolute", width: "100%", top: -32 }, fall]}
        >
          {Array.from({ length: 32 }, (_, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                top: (i % 16) * 2 + Math.floor(i / 16) * 32,
                left: `${((i % 16) * 37) % 100}%`,
                width: 4,
                height: 4,
                borderRadius: 2,
                backgroundColor: "#82cbbf",
              }}
            />
          ))}
        </Animated.View>
      )}
    </View>
  );
}
function Orb({ active }: { active: boolean }) {
  const reduced = useReducedMotion(),
    scale = useSharedValue(1);
  useEffect(() => {
    scale.value =
      active && !reduced
        ? withRepeat(withTiming(1.12, { duration: 680 }), -1, true)
        : 1;
  }, [active, reduced]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <Animated.View style={[s.orb, style]}>
      <View
        style={{
          backgroundColor: "#bceee5",
          width: 24,
          height: 24,
          borderRadius: 12,
        }}
      />
    </Animated.View>
  );
}
function Sheet({
  footer,
  close,
  children,
}: {
  close: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "#06212677",
        }}
      >
        <Pressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ flex: 1 }}
        />
        <SafeAreaView edges={["bottom"]} style={s.sheet}>
          <View style={s.grip} />
          <View style={{ alignItems: "flex-end", paddingHorizontal: 10 }}>
            <Tool name="close" label="Close" press={close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.pad}
          >
            {children}
          </ScrollView>
          {footer && (
            <View
              style={{ padding: 12, borderTopWidth: 1, borderColor: "#dce8e5" }}
            >
              {footer}
            </View>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
function ShareTicket({ reference, lang }: { reference: string; lang: Locale }) {
  const [svg, setSvg] = useState("");
  const link = trackingLink(reference, lang, process.env.EXPO_PUBLIC_SITE_URL);
  return (
    <>
      <Button
        title={j(lang, "share")}
        press={() => {
          void Share.share({ message: link })
            .catch(() => {
              /* Link remains selectable in the sheet. */
            })
            .finally(() => setSvg(trackingQR(link)));
        }}
      />
      {!!svg && (
        <Sheet close={() => setSvg("")}>
          <Text style={s.heading}>{j(lang, "qr")}</Text>
          <View style={{ alignItems: "center" }}>
            <SvgXml xml={svg} width={240} height={240} />
          </View>
          <Text selectable style={s.body}>
            {link}
          </Text>
        </Sheet>
      )}
    </>
  );
}
type CheckProps = {
  c: Client;
  lang: Locale;
  reference?: string;
  coin?: boolean;
};
function Community({ c, lang, reference, coin = false }: CheckProps) {
  const balance = useCivicBalance(c, coin);
  const eligible = usePeerReference(c, reference);
  const [visible, show] = useState(false);
  const t = communityText(lang),
    role = c.auth?.role;
  if (
    !eligible ||
    !role ||
    !["citizen", "district", "supervisor", "local_leader"].includes(role)
  )
    return null;
  const title = t(
    reference
      ? "flag"
      : role === "district" || role === "local_leader"
        ? "recognition"
        : role === "supervisor"
          ? "review"
          : "title",
  );
  return (
    <>
      {coin ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            t("champions") + " " + (balance?.points ?? "…") + " " + t("points")
          }
          accessibilityHint={t("earn")}
          style={[s.tool, { backgroundColor: "#fff1c2" }]}
          onPress={() => show(true)}
        >
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ color: "#75440b", fontWeight: "700" }}
          >
            ★ {balance?.points ?? "…"}
          </Text>
        </Pressable>
      ) : (
        <Button title={title} press={() => show(true)} />
      )}
      {visible && (
        <Sheet close={() => show(false)}>
          <Text style={s.heading}>{coin ? t("champions") : title}</Text>
          {coin && (
            <>
              <Text style={s.fieldLabel}>
                {t("allZones")} · {balance?.points ?? "…"} {t("points")} ·{" "}
                {t("impact")} {balance?.confirmed ?? "…"}
              </Text>
              <Text style={s.body}>{t("earn")}</Text>
            </>
          )}
          <RepairPanel c={c} lang={lang} reference={reference} />
        </Sheet>
      )}
    </>
  );
}
function RepairPanel({ c, lang, reference }: CheckProps) {
  const f = useCommunity(c, reference),
    t = communityText(lang);
  const [choosing, toggle] = useState(false);
  const [peerScan, setPeerScan] = useState<PhotoCheck>();
  useEffect(() => setPeerScan(undefined), [f.selected?.ref]);
  const { data: d, selected: r } = f;
  const citizen = f.role === "citizen",
    district = f.role === "district" || f.role === "local_leader";
  async function pick() {
    try {
      const result = await Photos.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
      });
      if (result.canceled) return;
      const file = new File(result.assets[0].uri);
      if (file.size > 5000000) throw Error();
      f.attach("");
      setPeerScan(undefined);
      const photo = await file.base64();
      const scan = await c.request<PhotoCheck>("media/scan", { photo });
      setPeerScan(scan);
      f.attach(scan.blocked ? "" : photo);
      f.tell(undefined);
    } catch {
      f.attach("");
      f.tell("checkPhoto");
    }
  }
  return (
    <>
      {f.feedback && (
        <Text accessibilityLiveRegion="polite" style={s.fieldLabel}>
          {t(f.feedback)} {f.feedback === "checkLimit" && t("retry")}
        </Text>
      )}
      {d && !r && (
        <View>
          <Text style={s.fieldLabel}>
            {t("activePolicy")} · {d.policy}
          </Text>
          {citizen && <Text style={s.sub}>{t("peers")}</Text>}
        </View>
      )}
      {f.busy && <Text style={s.body}>…</Text>}
      {!r && (
        <View style={s.row}>
          {!reference &&
          f.role !== "supervisor" &&
          f.role !== "local_leader" ? (
            <Button
              title={t("area") + " · " + talukaName(f.zone, lang) + " ▾"}
              press={() => toggle(!choosing)}
            />
          ) : (
            <Text style={s.body}>{talukaName(f.zone, lang)}</Text>
          )}
          <Button
            title={t("refresh")}
            disabled={f.busy}
            press={() => f.refresh()}
          />
        </View>
      )}
      {choosing && (
        <View style={s.row}>
          {f.zones.map((z) => (
            <Button
              key={z}
              title={talukaName(z, lang)}
              disabled={f.busy}
              primary={z === f.zone}
              press={() => {
                toggle(false);
                f.refresh(z, 0);
              }}
            />
          ))}
        </View>
      )}
      {r ? (
        <View style={s.card}>
          <Button title={t("back")} disabled={f.busy} press={f.reset} />
          <Text style={s.fieldLabel}>
            {categoryText(r.category, lang)} · {r.ref}
          </Text>
          {citizen ? (
            <>
              <Text style={s.sub}>{t("explain")}</Text>
              <View style={s.row}>
                {(["incomplete", "recurring"] as const).map((key) => (
                  <Button
                    key={key}
                    title={t(key)}
                    primary={key === f.issue}
                    press={() => f.change(key)}
                  />
                ))}
              </View>
              <Text style={s.sub}>{t("observation")}</Text>
              <TextInput
                style={[s.input, { minHeight: 85 }]}
                multiline
                accessibilityLabel={t("observation")}
                maxLength={600}
                value={f.note}
                onChangeText={f.write}
              />
              <Button
                title={(f.photo ? "✓ " : "") + t("evidence")}
                press={pick}
              />
              <MobileScan value={peerScan} lang={lang} />
            </>
          ) : (
            f.proof && (
              <>
                <Text style={s.fieldLabel}>{r.issue && t(r.issue)}</Text>
                <Text style={s.body}>{f.proof.note}</Text>
                <MobileScan value={f.proof.ai_check} lang={lang} />
                {f.proof.model && (
                  <Text style={s.sub}>
                    {t(
                      f.proof.model === "category-terms-v1"
                        ? "terms"
                        : "localModel",
                    )}{" "}
                    · {t("screened")} · {t(f.proof.location ?? "unavailable")}
                  </Text>
                )}
                {f.proof.after && (
                  <>
                    <Text style={s.fieldLabel}>{t("after")}</Text>
                    <Image
                      source={{
                        uri: "data:image/jpeg;base64," + f.proof.after,
                      }}
                      resizeMode="contain"
                      style={{ width: "100%", height: 180 }}
                    />
                  </>
                )}
                <Text style={s.fieldLabel}>{t("evidence")}</Text>
                <Image
                  source={{ uri: "data:image/jpeg;base64," + f.proof.photo }}
                  resizeMode="contain"
                  style={{ width: "100%", height: 240 }}
                />
              </>
            )
          )}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: f.consent }}
            onPress={() => f.agree(!f.consent)}
            style={s.button}
          >
            <Text style={s.body}>
              {f.consent ? "☑ " : "☐ "}
              {t(citizen ? "consent" : "field")}
            </Text>
          </Pressable>
          {citizen ? (
            <Button
              primary
              title={t("send")}
              disabled={!f.ready}
              press={f.submit}
            />
          ) : (
            <>
              <Button
                primary
                disabled={!f.consent || f.busy}
                title={t("verify")}
                press={() => f.decide("confirmed")}
              />
              <Button
                disabled={!f.consent || f.busy}
                title={t("reject")}
                press={() => f.decide("rejected")}
              />
            </>
          )}
        </View>
      ) : (
        d && (
          <>
            {d.leaders && (
              <View style={s.card}>
                {citizen && (
                  <Text style={s.body}>
                    {t("points")} · {d.points}
                  </Text>
                )}
                {d.recognized && (
                  <Text style={s.fieldLabel}>
                    {t("honoured")} {d.recognition}
                  </Text>
                )}
                <Text style={s.fieldLabel}>
                  {t("top")} {d.limit} · {talukaName(d.zone, lang)}
                </Text>
                <Text style={s.sub}>
                  {t("demo")} {d.program}
                </Text>
                {citizen && (
                  <Text style={s.sub}>
                    {t("privacy")} {t("continuity")}
                  </Text>
                )}
                {citizen && d.opted && (
                  <Text style={s.sub}>✓ {t("enrolled")}</Text>
                )}
                {citizen && !!d.points && (
                  <Button
                    title={t(d.opted ? "leave" : "join")}
                    disabled={f.busy}
                    press={f.enroll}
                  />
                )}
                {d.leaders.map((l, i) => (
                  <View key={l.code} style={s.row}>
                    <Text style={s.body}>
                      #{i + 1} · {l.mine ? t("you") : l.code.slice(0, 8)} ·{" "}
                      {l.points} {t("points")}
                    </Text>
                    {l.recognized ? (
                      <Text style={s.sub}>
                        ✓ {t("honoured")} {l.program}
                      </Text>
                    ) : (
                      district && (
                        <Button
                          primary
                          title={t("recognise")}
                          disabled={f.busy}
                          press={() => f.recognize(l.code)}
                        />
                      )
                    )}
                  </View>
                ))}
              </View>
            )}
            {d.history && d.history.length > 0 && (
              <View style={s.card}>
                <Text style={s.fieldLabel}>{t("history")}</Text>
                {d.history.map((h, i) => (
                  <Text key={i} style={s.sub}>
                    {h.ref} · {t(h.result)} · +{h.points}
                  </Text>
                ))}
              </View>
            )}
            {!d.items?.length && !d.leaders?.length && (
              <Text style={s.sub}>{t(district ? "noLeaders" : "empty")}</Text>
            )}
            {d.items?.map((item) => (
              <View key={item.id ?? item.ref} style={s.card}>
                <Text style={s.fieldLabel}>
                  {categoryText(item.category, lang)} ·{" "}
                  {item.issue ? t(item.issue) : statusLabel(item.state, lang)}
                </Text>
                {item.previous_policy && (
                  <Text style={s.sub}>
                    {t("earlier")} {d.policy}
                  </Text>
                )}
                {item.demo_site && (
                  <Text style={s.body}>
                    {t("sample")} · {item.demo_site}
                  </Text>
                )}
                <Text style={s.sub}>
                  {item.department} · {item.ref} · {localDate(lang, item.at)}
                </Text>
                <Button
                  disabled={f.busy || item.submitted}
                  title={t(
                    item.submitted ? "submitted" : citizen ? "flag" : "review",
                  )}
                  press={() => f.open(item)}
                />
              </View>
            ))}
            <View style={s.row}>
              {f.offset > 0 && (
                <Button
                  title={t("previous")}
                  disabled={f.busy}
                  press={() => f.refresh(f.zone, f.offset - 10)}
                />
              )}
              {d.more && (
                <Button
                  title={t("next")}
                  disabled={f.busy}
                  press={() => f.refresh(f.zone, f.offset + 10)}
                />
              )}
            </View>
          </>
        )
      )}
    </>
  );
}

function Tracking({
  c,
  r,
  lang,
  initial = "",
}: {
  c: Client;
  r?: Ticket;
  lang: Locale;
  initial?: string;
}) {
  const [ref, change] = useState(r?.ref ?? initial);
  const [audit, show] = useState(false);
  const { steps, error: problem } = useTracker(c, ref, r?.version);
  const error = referenceError(lang, ref, problem);
  return (
    <View style={{ gap: 10 }}>
      <Text style={[s.body, { fontWeight: "700" }]}>
        {r ? "TrustLoop · " : ""}
        {j(lang, r ? "timeline" : "track")}
      </Text>
      {!r && (
        <>
          <TextInput
            style={s.input}
            maxLength={19}
            autoCapitalize="characters"
            autoCorrect={false}
            accessibilityLabel={j(lang, "reference")}
            placeholder={j(lang, "reference") + " · CR-…"}
            value={ref}
            onChangeText={(x) => change(x.trim().toUpperCase())}
          />
          {c.following.map((f) => (
            <View key={f.ref} style={{ gap: 8 }}>
              <Button
                title={[
                  j(lang, "following"),
                  talukaName(f.zone, lang),
                  f.category,
                  statusLabel(f.state, lang),
                ].join(" · ")}
                press={() => change(f.ref)}
              />
              {f.can_signal && ref === f.ref && (
                <>
                  <Text style={s.body}>
                    Civic Proof Circle · {j(lang, "signal")}
                  </Text>
                  <Button
                    title={j(lang, "activeSignal")}
                    press={() => c.signal(f, "active")}
                  />
                  <Button
                    title={j(lang, "fixedSignal")}
                    press={() => c.signal(f, "fixed")}
                  />
                </>
              )}
            </View>
          ))}
        </>
      )}
      {error && <Text style={s.sub}>{error}</Text>}
      {r && !r.hidden && !r.restricted && steps.length > 0 && (
        <ShareTicket reference={r.ref} lang={lang} />
      )}
      {c.auth?.role === "citizen" &&
        steps.some((x) => x.stage === "Photo submitted for review") &&
        ["Citizen confirmed", "Awaiting citizen confirmation"].includes(
          steps.at(-1)?.stage ?? "",
        ) && <Community c={c} lang={lang} reference={ref} />}
      {steps.length > 0 && <Text style={s.sub}>{j(lang, "trust")}</Text>}
      {steps.map((step) => (
        <View
          key={step.audit}
          style={{ paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: teal }}
        >
          <Text style={s.body}>
            {milestone(lang, step.stage)}{" "}
            {step.target && localDate(lang, step.target)}
          </Text>
          <Text style={s.sub}>
            {milestone(lang, step.role)} · {step.department} ·{" "}
            {localDate(lang, step.at)}
          </Text>
          {audit && (
            <Text selectable style={s.sub}>
              {step.audit}
            </Text>
          )}
        </View>
      ))}
      {!!steps.length && (
        <Button
          title={j(lang, "audit") + (audit ? " −" : " +")}
          press={() => show(!audit)}
        />
      )}
    </View>
  );
}
function DeadlineCard({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const form = useDelay(c, r);
  const [title, ...lines] = delayText(lang, r);
  if (!title) return null;
  return (
    <View
      style={[
        s.card,
        {
          borderLeftWidth: 4,
          borderLeftColor: r.sla?.step === "pre_breach" ? teal : "#a34415",
          padding: 12,
          gap: 8,
        },
      ]}
    >
      <Text accessibilityLiveRegion="polite" style={s.fieldLabel}>
        {title}
      </Text>
      {lines.map((line) => (
        <Text key={line} style={s.sub}>
          {line}
        </Text>
      ))}
      {form.edit && (
        <>
          <Text style={s.fieldLabel}>{j(lang, "delayReason")}</Text>
          <View style={s.row}>
            {delayReasons.map((reason) => (
              <Button
                key={reason}
                title={j(lang, reason) + (form.reason === reason ? " ✓" : "")}
                primary={form.reason === reason}
                press={() => form.setReason(reason)}
              />
            ))}
          </View>
          <Text style={s.fieldLabel}>{j(lang, "delayHours")}</Text>
          <TextInput
            style={s.input}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="1–9999"
            accessibilityLabel={j(lang, "delayHours")}
            value={form.hours}
            onChangeText={form.setHours}
          />
          <Button
            title={j(lang, "saveDelay")}
            primary
            disabled={form.disabled}
            press={form.submit}
          />
        </>
      )}
      {form.approve && (
        <Button
          primary
          title={j(lang, "signReview")}
          disabled={c.busy}
          press={() => c.slaAction(r, "administrative-review")}
        />
      )}
      {form.acknowledge && (
        <Button
          title={j(lang, "acknowledge")}
          disabled={c.busy}
          press={() => c.slaAction(r, "acknowledge")}
        />
      )}
    </View>
  );
}
function CaseReview({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const t = labels[lang],
    proof = useProof(c, r);
  const item = c.catalog?.items.find(
    (i) => i.code === r.category && i.zone === r.zone,
  );
  const photos = proof.photos;
  return (
    <View style={s.card}>
      <Text style={{ color: teal, fontWeight: "700" }}>
        {statusLabel(r.state, lang)} · {talukaName(r.zone, lang)}
      </Text>
      <Text style={[s.body, { fontSize: 21, fontWeight: "700" }]}>
        {item?.label ?? r.category}
      </Text>
      <Text selectable style={s.body}>
        {r.ref}
      </Text>
      <Text style={s.sub}>
        {j(lang, "due")} · {localDate(lang, r.deadline)}
      </Text>
      {r.sla && (
        <DeadlineCard
          key={r.ref + r.episode + r.sla.step + r.version}
          c={c}
          r={r}
          lang={lang}
        />
      )}
      {proof.loading && <Text>{j(lang, "loading")}</Text>}
      {proof.failed && (
        <>
          <Text accessibilityRole="alert">{j(lang, "failed")}</Text>
          <Button title={t[25]} press={proof.retry} />
        </>
      )}
      {photos?.geotag && <Text>{tagLabel(photos.geotag, lang)}</Text>}
      {photos?.after &&
        (["before", "after"] as const).map((k) => (
          <View key={k}>
            <Text style={s.body}>{j(lang, k)}</Text>
            {photos[k] ? (
              <Image
                accessibilityLabel={j(lang, k)}
                source={{ uri: "data:image/jpeg;base64," + photos[k] }}
                style={{
                  width: "100%",
                  height: 180,
                  backgroundColor: "#edf3f1",
                  borderRadius: 12,
                }}
                resizeMode="contain"
              />
            ) : (
              <Text style={s.sub}>{j(lang, "absent")}</Text>
            )}
          </View>
        ))}
      {r.state === "RESOLVED" && !c.pending.some((p) => p.op.ref === r.ref) && (
        <>
          <Text style={s.body}>{j(lang, "proof")}</Text>
          <Button
            title={t[40]}
            disabled={c.busy}
            press={() =>
              Alert.alert(t[40], j(lang, "reopen"), [
                { text: t[15] },
                { text: t[10], onPress: () => c.action(r, "dispute") },
              ])
            }
          />
          <Button
            title={t[11]}
            primary
            disabled={c.busy || !photos || !c.online}
            press={() => c.action(r, "confirm-resolution")}
          />
        </>
      )}
      <PolicyCase {...{ c, lang, r }} />
      <CaseThread c={c} t={t} lang={lang} r={r} role="citizen" />
      {!r.hidden && !r.restricted && <Tracking c={c} r={r} lang={lang} />}
    </View>
  );
}
function Estimate({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const [hours, set] = useState("");
  if (r.estimate)
    return <Text>ETA · {new Date(r.estimate).toLocaleString()}</Text>;
  return (
    <View style={s.row}>
      <TextInput
        style={[s.input, { flex: 1 }]}
        placeholder={intakeLabelSet(lang).hours}
        keyboardType="numeric"
        value={hours}
        onChangeText={set}
      />
      <Button
        title={intakeLabelSet(lang).shareEta}
        disabled={c.busy || !(Number(hours) > 0)}
        press={() =>
          c.estimate(r, new Date(Date.now() + Number(hours) * 3600000))
        }
      />
    </View>
  );
}
function JoinReport({ c, lang }: { c: Client; lang: Locale }) {
  const match = useMatch(c, true);
  return match ? (
    <View style={s.card}>
      <Text>
        {match.count
          ? match.count + " " + j(lang, "reports")
          : j(lang, "similar")}{" "}
        · {c.current?.draft.zone} · {c.current?.draft.category} ·{" "}
        {new Date(match.created).toLocaleString()}
      </Text>
      <Text style={s.sub}>{j(lang, "follow")}</Text>
      <Button
        title={j(lang, "join")}
        disabled={c.busy}
        press={() => c.join(match)}
      />
    </View>
  ) : null;
}
function Editor({
  c,
  t,
  lang,
  close,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  close: () => void;
}) {
  const h = c.current!,
    [d, set] = useState(fields(h.draft)),
    [pick, choose] = useState<"zone" | "category" | "urgency">(),
    [showPin, setShowPin] = useState(true);
  const previous = useRef(fields(h.draft)),
    focused = useRef("");
  const [changed, flash] = useState(false);
  useEffect(() => {
    const before = previous.current,
      next = fields(h.draft);
    previous.current = next;
    const changes = changedSlots(before, next);
    if (!Object.keys(changes).length) return;
    set((local) => {
      const patch: Partial<Draft> = {};
      const dirty = changedSlots(before, local);
      for (const key of Object.keys(changes) as (keyof Draft)[]) {
        if (
          dirty[key] ||
          focused.current === key ||
          (["lat", "lon", "zone", "location_precision"].includes(key) &&
            (dirty.zone || dirty.lat || dirty.lon))
        )
          continue;
        Object.assign(patch, { [key]: next[key] });
      }
      return { ...local, ...patch };
    });
    flash(true);
    const timer = setTimeout(() => flash(false), 2400);
    return () => clearTimeout(timer);
  }, [h.version]);
  const items = c.catalog?.items ?? [];
  const valid =
    d.description.trim().length >= 2 &&
    items.some((i) => i.code === d.category && i.zone === d.zone) &&
    !!d.affected &&
    d.urgency !== "unknown";
  const dirty =
    JSON.stringify(fields(h.draft)) !== JSON.stringify(fields(d)) ||
    h.pack !== c.catalog?.pack;
  const signals = signalLabels(lang);
  const { value: impact } = useImpact(c, dirty);
  const teams =
    d.zone === h.draft.zone &&
    d.category === h.draft.category &&
    d.description === h.draft.description
      ? h.draft.dept_clarification
      : undefined;
  const selected = d.selected_services ?? teams?.confirmed ?? [];
  const [search, filter] = useState("");
  const categories = new Map(
    items.map((i) => [i.code, categoryText(i.code, lang, i.label)]),
  );
  const keys =
    pick === "zone"
      ? Array.from(new Set(items.map((i) => i.zone)))
      : pick === "category"
        ? Array.from(categories.keys())
        : ["low", "normal", "high"];
  const k = intakeLabelSet(lang);
  return (
    <Sheet
      close={close}
      footer={
        !pick && (
          <View>
            {valid && d.lat == null && (
              <Text style={s.sub}>{k.zoneOnlyNotice}</Text>
            )}
            <Button
              primary
              disabled={
                !valid || c.busy || (!!d.assisted && !d.assisted.consent)
              }
              title={dirty ? t[2] : t[3]}
              press={() => {
                if (dirty) {
                  void c.save(d).then((ok) => {
                    if (ok) close();
                  });
                } else {
                  close();
                  void c.confirm();
                }
              }}
            />
          </View>
        )
      }
    >
      <Text style={s.heading}>
        {pick === "zone"
          ? t[5]
          : pick === "category"
            ? t[6]
            : pick === "urgency"
              ? t[7]
              : t[16]}
      </Text>
      {pick ? (
        <>
          <Button
            title={t[15]}
            press={() => {
              filter("");
              choose(undefined);
            }}
          />
          <TextInput
            style={s.input}
            value={search}
            onChangeText={filter}
            placeholder={t[23]}
            accessibilityLabel={t[23]}
          />
          {keys
            .filter((k) =>
              (
                k +
                " " +
                (pick === "category"
                  ? categories.get(k)
                  : pick === "zone"
                    ? zoneText(k, lang)
                    : urgencyText(k, lang))
              )
                .toLowerCase()
                .includes(search.toLowerCase()),
            )
            .slice(0, 100)
            .map((k) => (
              <Button
                key={k}
                title={
                  pick === "category"
                    ? categories.get(k)!
                    : pick === "urgency"
                      ? urgencyText(k, lang)
                      : pick === "zone"
                        ? zoneText(k, lang)
                        : k
                }
                press={() => {
                  set((prev) => ({
                    ...prev,
                    [pick]: k,
                    ...(pick !== "urgency" && prev[pick] !== k
                      ? { selected_services: undefined }
                      : {}),
                    ...(pick === "category" && prev.category !== k
                      ? { answers: undefined }
                      : {}),
                    ...(pick === "zone"
                      ? {
                          lat: null,
                          lon: null,
                          location_precision: "taluka" as const,
                        }
                      : {}),
                  }));
                  filter("");
                  choose(undefined);
                }}
              />
            ))}
        </>
      ) : (
        <>
          <Text style={s.sub}>
            {draftCompletion(d).filled}/5 · {dirty ? k.edited : k.saved} ·{" "}
            {valid ? k.ready : k.draftTitle}
          </Text>
          {h.draft.ai_review_required && (
            <Text style={s.fieldLabel}>{signals.review}</Text>
          )}
          <MobileImpact value={impact} lang={lang} />
          {teams && (
            <View style={s.card}>
              <Text style={s.fieldLabel}>{signals.teams}</Text>
              <Text>
                {signals.primary} · {signals.service[teams.primary]}.{" "}
                {signals.help}
              </Text>
              <View style={s.row}>
                <Chip
                  label={signals.only}
                  active={selected.length === 1}
                  onPress={() =>
                    set({ ...d, selected_services: [teams.primary] })
                  }
                />
                {teams.candidates
                  .filter((x) => x.service !== teams.primary)
                  .map((x) => (
                    <Chip
                      key={x.service}
                      label={signals.service[x.service] + " · " + x.dept}
                      active={selected.includes(x.service)}
                      onPress={() =>
                        set({
                          ...d,
                          selected_services: selected.includes(x.service)
                            ? selected.filter((n) => n !== x.service)
                            : [...selected, x.service],
                        })
                      }
                    />
                  ))}
              </View>
            </View>
          )}
          <Assisted {...{ c, lang, d, set }} />
          {changed && (
            <Text accessibilityLiveRegion="polite">{k.justFilled}</Text>
          )}
          <VisionPanel
            c={c}
            lang={lang}
            chat={h.chat}
            onAccept={(s) => {
              set((prev) => {
                const next = { ...prev, selected_services: undefined };
                if (s.suggested_category) next.category = s.suggested_category;
                if (s.urgency_hint !== "unknown")
                  next.urgency = s.urgency_hint as Draft["urgency"];
                if (
                  s.summary &&
                  (!next.description || next.description.trim().length < 2)
                )
                  next.description = s.summary;
                return next;
              });
              c.setVision(null);
            }}
          />
          <AppendCard
            c={c}
            lang={lang}
            draft={d}
            onMergeDraft={(text) =>
              set((prev) => ({
                ...prev,
                description: text,
                selected_services: undefined,
              }))
            }
          />
          <Text style={s.sub}>
            {c.isLocal ? t[18] : draftChecks(h.draft, lang).join("\n")}{" "}
            {h.draft.entities?.join(" ")}
          </Text>
          <TextInput
            style={s.input}
            multiline
            accessibilityLabel={t[9]}
            onFocus={() => (focused.current = "description")}
            onBlur={() => (focused.current = "")}
            maxLength={2000}
            value={d.description}
            onChangeText={(description) =>
              set({ ...d, description, selected_services: undefined })
            }
          />
          <Text>{d.description.length}/2000</Text>
          <Button
            title={
              t[6] +
              " · " +
              (h.draft.photo_unresolved &&
              d.category === (h.draft.category || "")
                ? k.photoUnresolved
                : categories.get(d.category) || "—")
            }
            press={() => choose("category")}
          />
          <View style={s.row}>
            <Button
              title={t[5] + " · " + (zoneText(d.zone, lang) || "—")}
              press={() => choose("zone")}
            />
            <Button
              title={
                "📍 " + intakeLabelSet(lang).pinTitle + (showPin ? " −" : " +")
              }
              primary={showPin}
              press={() => setShowPin(!showPin)}
            />
          </View>
          {showPin && (
            <PinPicker
              c={c}
              lang={lang}
              value={{
                lat: d.lat ?? null,
                lon: d.lon ?? null,
                zone: d.zone,
                precision: d.location_precision ?? null,
                locality: d.locality ?? "",
              }}
              onPick={(next) => {
                set((prev) => ({
                  ...prev,
                  lat: next.lat !== undefined ? next.lat : prev.lat,
                  lon: next.lon !== undefined ? next.lon : prev.lon,
                  zone: next.zone ?? prev.zone,
                  location_precision:
                    (next.precision as Draft["location_precision"]) ??
                    prev.location_precision,
                }));
              }}
              onLocality={(locality) => set((prev) => ({ ...prev, locality }))}
            />
          )}
          <NewsPanel
            c={c}
            lang={lang}
            zone={d.zone}
            category={d.category || undefined}
          />
          <Text>{t[7]}</Text>
          <View style={s.row}>
            {["low", "normal", "high"].map((u) => (
              <Chip
                key={u}
                active={u === d.urgency}
                label={urgencyText(u, lang)}
                onPress={() => set({ ...d, urgency: u })}
              />
            ))}
          </View>
          {h.draft.urgency_estimate && d.urgency === h.draft.urgency && (
            <Text accessibilityLiveRegion="polite">
              {urgencyNote(h.draft.urgency_estimate, lang)}
            </Text>
          )}
          <Text>{t[8]}</Text>
          <TextInput
            style={s.input}
            onFocus={() => (focused.current = "affected")}
            onBlur={() => (focused.current = "")}
            value={d.affected?.toString() ?? ""}
            accessibilityLabel={t[8]}
            keyboardType="number-pad"
            onChangeText={(n) => set({ ...d, affected: Number(n) || null })}
          />
          {!!h.draft.entities?.length && (
            <Chip
              label={(d.consent ? "✓ " : "○ ") + t[31]}
              active={!!d.consent}
              onPress={() => set({ ...d, consent: !d.consent })}
            />
          )}
        </>
      )}
    </Sheet>
  );
}
const threadStyles = StyleSheet.create({
  wrap: { gap: 8, marginTop: 4 },
  toggle: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#e0eeeb",
  },
  msg: {
    borderWidth: 1,
    borderColor: "#dce8e5",
    borderRadius: 12,
    padding: 10,
    backgroundColor: "#f8faf7",
    gap: 4,
  },
  msgMine: { borderColor: "#9ccfc7", backgroundColor: "#eaf6f3" },
  meta: { fontSize: 12, color: "#526765" },
  body: { fontSize: 15, color: "#163738", lineHeight: 21 },
  box: {
    borderWidth: 1,
    borderColor: "#dce8e5",
    borderRadius: 12,
    padding: 10,
    backgroundColor: "#f8faf7",
    gap: 8,
  },
  note: { fontSize: 13, color: "#526765" },
  notice: {
    borderWidth: 1,
    borderColor: "#e5c07b",
    backgroundColor: "#fbf4e2",
    borderRadius: 10,
    padding: 8,
  },
  rowCheck: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#8bb5ae",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  checkOn: { backgroundColor: teal, borderColor: teal },
  reveal: { backgroundColor: "#e8f4f1", borderRadius: 10, padding: 8, gap: 4 },
});
function CaseThread({
  c,
  t,
  lang,
  r,
  role,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  r: Ticket;
  role: "citizen" | "staff";
}) {
  const tl = threadLabels[lang];
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<CaseThreadState | null>(null);
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [askContact, ask] = useState(false);
  const [revealed, setRevealed] = useState<CallbackContact | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const caseEvents = c.events.filter((e) => e.kind.startsWith("case.")).length;
  const protectedCase = !!r.hidden || !!r.restricted;
  const apply = (next: CaseThreadState) => {
    setThread(next);
    if (next.callback_state !== "shared") setRevealed(null);
  };
  async function refresh() {
    try {
      apply(await c.getThread(r.ref));
    } catch (e) {
      c.fail(e instanceof Error ? e.message : "Unavailable");
    }
  }
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    c.getThread(r.ref)
      .then((next) => {
        if (alive) apply(next);
      })
      .catch((e) => {
        if (alive) c.fail(e instanceof Error ? e.message : "Unavailable");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, r.ref, caseEvents, c.stamp]);
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);
  const quota = thread?.quota;
  const cooldownSec = quota?.cooldown_until
    ? Math.max(
        0,
        Math.ceil((new Date(quota.cooldown_until).getTime() - nowMs) / 1000),
      )
    : 0;
  const unansweredBlocked = !!quota && quota.unanswered_remaining <= 0;
  const capBlocked =
    !!quota &&
    (quota.hour_remaining <= 0 ||
      quota.day_remaining <= 0 ||
      quota.episode_remaining <= 0);
  const closed = r.state === "CLOSED";
  useEffect(() => {
    if (
      !open ||
      !c.online ||
      (revealed &&
        (revealed.expires !== thread?.callback_expires ||
          Date.parse(revealed.expires) <= nowMs))
    )
      setRevealed(null);
  }, [open, c.online, revealed, thread?.callback_expires, nowMs]);
  useEffect(() => {
    setRevealed(null);
    setContact("");
    setConsent(false);
    setReply("");
    setNote("");
    setThread(null);
  }, [r.ref]);
  const sendBlocked =
    closed || (!!quota && (cooldownSec > 0 || unansweredBlocked || capBlocked));
  const blockText =
    cooldownSec > 0
      ? `${tl.wait} ${cooldownSec}s…`
      : unansweredBlocked
        ? tl.waitingForReply
        : capBlocked
          ? tl.limitReached
          : "";
  const showAnonymous = protectedCase || (!!thread && !thread.callback_allowed);
  return (
    <View style={threadStyles.wrap}>
      {showAnonymous && (
        <View style={threadStyles.notice}>
          <Text style={threadStyles.note}>{tl.anonymousOnly}</Text>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={threadStyles.toggle}
        onPress={() => setOpen(!open)}
      >
        <Text style={{ color: "#114c46", fontWeight: "700", fontSize: 15 }}>
          {tl.caseThread} ·{" "}
          {role === "citizen" ? tl.messageOfficer : tl.replyToCitizen}
        </Text>
      </Pressable>
      {open && (
        <View style={{ gap: 8 }}>
          {loading && !thread && (
            <Text style={threadStyles.note}>{tl.loading}</Text>
          )}
          {thread && (
            <>
              {thread.messages.length === 0 && (
                <Text style={threadStyles.note}>{tl.noMessages}</Text>
              )}
              {thread.messages.map((m) => (
                <View
                  key={m.id}
                  style={[threadStyles.msg, m.mine && threadStyles.msgMine]}
                >
                  <View style={s.row}>
                    <Text
                      style={{
                        fontWeight: "700",
                        fontSize: 12,
                        color: "#114c46",
                      }}
                    >
                      {m.sender}
                    </Text>
                    <Text style={threadStyles.meta}>
                      {new Date(m.at).toLocaleString()}
                    </Text>
                    {m.kind !== "message" && (
                      <Text style={threadStyles.meta}>
                        {m.kind.replace(/_/g, " ")}
                      </Text>
                    )}
                  </View>
                  <Text selectable style={threadStyles.body}>
                    {m.body}
                  </Text>
                  {m.audit && (
                    <Text style={threadStyles.meta}>
                      {tl.auditRecorded} · {m.audit}
                    </Text>
                  )}
                  <Text style={threadStyles.meta}>{tl.mockNotify}</Text>
                </View>
              ))}
              <TextInput
                multiline
                style={s.input}
                accessibilityLabel={tl.reply}
                placeholder={tl.maskingNote}
                value={reply}
                onChangeText={setReply}
              />
              <Text style={threadStyles.note}>{tl.maskingNote}</Text>
              {role === "citizen" && quota && (
                <Text style={threadStyles.note}>
                  {quota.unanswered_remaining} {tl.repliesLeft} ·{" "}
                  {quota.hour_remaining}/5 {tl.thisHour}
                </Text>
              )}
              {sendBlocked && blockText && (
                <Text style={threadStyles.note}>{blockText}</Text>
              )}
              {!c.online && <Text style={threadStyles.note}>{tl.offline}</Text>}
              <Button
                primary
                title={tl.sendMessage}
                disabled={
                  !c.online || c.busy || reply.trim().length < 2 || sendBlocked
                }
                press={() =>
                  void c.run(async () => {
                    await c.sendThreadMessage(r.ref, reply.trim());
                    setReply("");
                    await refresh();
                  })
                }
              />
              {role === "citizen" && quota && (
                <View style={threadStyles.box}>
                  <Button
                    title={tl.escalate}
                    disabled={!quota.can_escalate || c.busy}
                    press={() =>
                      void c.run(async () => {
                        await c.escalateCase(r.ref);
                        await refresh();
                      })
                    }
                  />
                  {!quota.can_escalate && (
                    <Text style={threadStyles.note}>
                      {quota.escalate_reason === "cooldown"
                        ? tl.escalateCooldown
                        : tl.escalateHint}
                    </Text>
                  )}
                </View>
              )}
              {role === "citizen" &&
                thread.callback_allowed &&
                !closed &&
                thread.callback_state === "requested" && (
                  <View style={threadStyles.box}>
                    <Text style={{ fontWeight: "700" }}>{tl.shareContact}</Text>
                    <TextInput
                      style={s.input}
                      accessibilityLabel={tl.contact}
                      placeholder={tl.contactPlaceholder}
                      value={contact}
                      onChangeText={setContact}
                    />
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: consent }}
                      style={threadStyles.rowCheck}
                      onPress={() => setConsent(!consent)}
                    >
                      <View
                        style={[
                          threadStyles.check,
                          consent && threadStyles.checkOn,
                        ]}
                      >
                        {consent && (
                          <Text style={{ color: "white", fontSize: 13 }}>
                            ✓
                          </Text>
                        )}
                      </View>
                      <Text style={[threadStyles.note, { flex: 1 }]}>
                        {tl.consentShare}
                      </Text>
                    </Pressable>
                    {!consent && (
                      <Text style={threadStyles.note}>
                        {tl.consentRequired}
                      </Text>
                    )}
                    <Button
                      primary
                      title={tl.shareContact}
                      disabled={
                        !c.online ||
                        c.busy ||
                        !consent ||
                        contact.trim().length < 7
                      }
                      press={() =>
                        void c.run(async () => {
                          await c.shareCallback(r.ref, contact.trim());
                          setContact("");
                          setConsent(false);
                          await refresh();
                        })
                      }
                    />
                  </View>
                )}
              {role === "citizen" &&
                thread.callback_allowed &&
                thread.callback_state === "shared" && (
                  <View style={threadStyles.box}>
                    <Text style={threadStyles.note}>
                      {tl.contactShared} · {tl.expiry}
                      {thread.callback_expires
                        ? `: ${new Date(thread.callback_expires).toLocaleString()}`
                        : ""}
                    </Text>
                    <Button
                      title={tl.revokeContact}
                      press={() =>
                        void c.run(async () => {
                          await c.revokeCallback(r.ref);
                          await refresh();
                        })
                      }
                    />
                  </View>
                )}
              {role === "staff" && !closed && thread.callback_allowed && (
                <View style={threadStyles.box}>
                  <Text style={{ fontWeight: "700" }}>
                    {tl.requestCallback}
                  </Text>
                  <TextInput
                    style={s.input}
                    accessibilityLabel={tl.callbackNote}
                    placeholder={tl.callbackNote}
                    value={note}
                    onChangeText={setNote}
                  />
                  <Button
                    title={tl.requestCallback}
                    disabled={!c.online || c.busy}
                    press={() =>
                      void c.run(async () => {
                        await c.requestCallback(r.ref, note.trim());
                        setNote("");
                        await refresh();
                      })
                    }
                  />
                  {thread.callback_state === "shared" && (
                    <View style={{ gap: 6 }}>
                      <Text style={threadStyles.note}>
                        {tl.contactShared} · {tl.expiry}
                        {thread.callback_expires
                          ? `: ${new Date(thread.callback_expires).toLocaleString()}`
                          : ""}
                      </Text>
                      <Button
                        title={tl.viewContact}
                        disabled={!c.online || c.busy}
                        press={() => ask(true)}
                      />
                      {askContact && (
                        <Sheet close={() => ask(false)}>
                          <Text>{tl.accessConfirm}</Text>
                          <Button
                            title={tl.viewContact}
                            press={() => {
                              ask(false);
                              void c.run(async () =>
                                setRevealed(await c.viewCallback(r.ref)),
                              );
                            }}
                          />
                        </Sheet>
                      )}
                      {revealed && (
                        <View style={threadStyles.reveal}>
                          <Text selectable style={{ fontWeight: "700" }}>
                            {tl.contact}: {revealed.contact}
                          </Text>
                          <Text style={threadStyles.note}>
                            {tl.verifiedConsent} · {tl.consentedAt}:{" "}
                            {new Date(revealed.consented_at).toLocaleString()}
                          </Text>
                          <Text style={threadStyles.note}>
                            {tl.expires}:{" "}
                            {new Date(revealed.expires).toLocaleString()}
                          </Text>
                          <Text style={threadStyles.note}>
                            {tl.accessAudit}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}
function sevColor(sev?: string | null) {
  return sev === "HIGH"
    ? "#b3261e"
    : sev === "MEDIUM"
      ? "#c07a12"
      : sev === "LOW"
        ? "#2f8a5f"
        : "#3b7ea1";
}
function etaText(a: RegionalAdvisory, t: string[], lang: Locale) {
  if (a.status === "RESOLVED" || a.eta_state === "RESOLVED") return t[38];
  if (a.status === "CANCELLED") return "—";
  if (a.eta_state === "UNKNOWN" || !a.estimated_completion_at)
    return `${t[59]} —`;
  const ms = new Date(a.estimated_completion_at).getTime() - Date.now();
  const dur = (v: number) => {
    const totalH = Math.floor(v / 3600000);
    const d = Math.floor(totalH / 24);
    const h = totalH % 24;
    const m = Math.floor((v % 3600000) / 60000);
    return d ? `${d}d ${h}h` : `${h}h ${m}m`;
  };
  if (a.eta_state === "OVERDUE" || ms < 0)
    return `${t[37]} ${dur(Math.abs(ms))}`;
  return `${t[36]} · ${dur(ms)}${lang === "en" ? "" : ""}`;
}
function MapSheet({
  c,
  t,
  lang,
  initialZone,
  close,
  onAsk,
  onReport,
}: {
  c: Client;
  t: string[];
  lang: Locale;
  initialZone: string;
  close: () => void;
  onAsk: (z: string) => void;
  onReport: (z: string) => void;
}) {
  const [zone, setZone] = useState(initialZone);
  const [explore, setExplore] = useState(false);
  const [report, setReport] = useState("");
  const scoped = c.cases.filter((r) => !r.restricted && !r.hidden);
  const selectedReport = scoped.find((r) => r.ref === report);
  const pins = areaMarkers(scoped, lang);
  const [heat, showHeat] = useState(false);
  const [satellite, switchLayer] = useState(false);
  const [zoom, setZoom] = useState(1);
  const copy = mapCopy[lang];
  const [center, pan] = useState<[number, number]>();
  useEffect(() => pan(undefined), [zone]);
  const { viewBox, markers, frame } = mapFrame(zone, zoom, center);
  const directions = pinControls(frame, lang, null).filter((a) =>
    ["←", "→", "↑", "↓"].includes(a.icon),
  );
  function resetMap() {
    pan(undefined);
    setZoom(1);
  }

  const town = nandedTalukas.find((t) => t.zone === zone);
  useEffect(() => {
    void c.loadRegions();
  }, []);
  useEffect(() => {
    if (zone) void c.loadRegion(zone);
  }, [zone]);
  const detail = c.region && c.region.zone === zone ? c.region : null;
  const summary = (z: string) => c.regions.find((r) => r.zone === z);
  return (
    <Sheet close={close}>
      <Text style={s.heading}>{t[52]}</Text>
      <Button
        primary={heat}
        title={j(lang, "radar")}
        press={() => showHeat(!heat)}
      />
      {heat && (
        <>
          <Text style={s.body}>{radarText(c, zone, lang)}</Text>
          <View style={s.row}>
            {legend.map((item) => (
              <View key={item.key} style={s.row}>
                <View
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 6,
                    backgroundColor: item.color,
                  }}
                />
                <Text style={s.sub}>{j(lang, item.key)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      <Text style={s.sub}>
        {t[58]}
        {c.region?.offline
          ? ` · ${t[44]} · ${new Date(c.regionsAt).toLocaleString()}`
          : ""}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.chipRow}
      >
        {nandedTalukas.map((tk) => (
          <Button
            key={tk.zone}
            title={tk.names[lang]}
            primary={zone === tk.zone}
            press={() => setZone(tk.zone)}
          />
        ))}
      </ScrollView>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        <Button
          title={
            intakeLabelSet(lang).openMap + " · " + intakeLabelSet(lang).useGps
          }
          press={() => {
            setReport("");
            setExplore(true);
          }}
        />
        {explore && (
          <Sheet close={() => setExplore(false)}>
            <CivicMap
              lang={lang}
              online={c.online}
              area={town}
              selected={report}
              markers={pins}
              onOpen={(id) => {
                if (scoped.some((r) => r.ref === id)) {
                  setReport(id);
                  return;
                }
                setZone(id);
                setExplore(false);
              }}
            />
            {selectedReport && (
              <Text style={s.sub}>
                {pins.find((p) => p.id === report)?.label}
              </Text>
            )}
          </Sheet>
        )}
        <Button
          title={copy[0]}
          primary={satellite}
          press={() => {
            switchLayer(true);
            setZoom(Math.min(zoom, 8));
          }}
        />
        <Button
          title={copy[1]}
          primary={!satellite}
          press={() => switchLayer(false)}
        />
        <Button
          title="−"
          label={copy[4]}
          disabled={zoom === 1}
          press={() => (zoom === 2 ? resetMap() : setZoom(zoom / 2))}
        />
        <Button
          title="+"
          label={copy[3]}
          disabled={zoom >= (satellite ? 8 : 512)}
          press={() => setZoom(zoom * 2)}
        />
        <Button title="⛶" label={copy[5]} press={resetMap} />
      </View>
      <View
        style={{
          aspectRatio: 1,
          width: "100%",
          borderRadius: 18,
          overflow: "hidden",
          backgroundColor: "#e6f3f1",
        }}
      >
        <Svg width="100%" height="100%" viewBox={viewBox}>
          {satellite && (
            <MapPhoto
              href={require("../../../packages/design/nanded.jpg")}
              width={1000}
              height={1000}
            />
          )}
          {nandedTalukas.map((tk) => (
            <Path
              key={tk.zone}
              d={tk.path}
              fill={
                heat
                  ? radarColor(risk(summary(tk.zone))) + "b8"
                  : tk.zone === zone
                    ? "#ffcb4c66"
                    : satellite
                      ? "#062d3010"
                      : "#f6f3e9"
              }
              stroke={
                tk.zone === zone
                  ? "#ffcd50"
                  : satellite
                    ? "#ffffffe0"
                    : "#8ba2a0"
              }
              strokeWidth={(tk.zone === zone ? 6 : 3) / zoom}
              onPress={() => setZone(tk.zone)}
            />
          ))}
          {!satellite && <StreetLayer frame={frame} lang={lang} px={330} />}
          {markers.map((tk) => {
            const active = summary(tk.zone)?.active_advisories ?? 0;
            const chosen = zone === tk.zone;
            const [x, y] = tk.label;
            return (
              <G
                key={tk.zone}
                transform={tk.transform}
                onPress={() => setZone(tk.zone)}
              >
                <Line
                  x1={tk.x}
                  y1={tk.y - 15}
                  x2={x}
                  y2={y - 6}
                  stroke={satellite ? "white" : "#254640"}
                  strokeWidth={3}
                />
                <G x={tk.x} y={tk.y}>
                  <Path
                    d={pinPath}
                    fill={
                      chosen
                        ? "#ad391b"
                        : active
                          ? sevColor(summary(tk.zone)?.top_severity)
                          : "#123e3a"
                    }
                    stroke={chosen ? "#ffdd72" : "white"}
                    strokeWidth={chosen ? 6 : 3}
                  />
                  {active ? (
                    <Caption
                      fontSize={22}
                      fontWeight="bold"
                      fill="white"
                      y={-24}
                      textAnchor="middle"
                    >
                      {active}
                    </Caption>
                  ) : (
                    <Circle cy={-32} r={7} fill="white" />
                  )}
                </G>
                {[true, false].map((outline) => (
                  <Caption
                    key={String(outline)}
                    x={x}
                    y={y}
                    fontSize={26}
                    fontWeight="bold"
                    textAnchor="middle"
                    stroke={
                      outline
                        ? chosen
                          ? "#ffdf82"
                          : satellite
                            ? "#153932"
                            : "white"
                        : "none"
                    }
                    strokeWidth={7}
                    fill={chosen || !satellite ? "#143d37" : "white"}
                  >
                    {tk.names[lang]}
                  </Caption>
                ))}
              </G>
            );
          })}
        </Svg>
      </View>
      {!!directions.length && (
        <View style={[s.row, { justifyContent: "center" }]}>
          {directions.map(({ icon, label, next }) => (
            <Button
              key={icon}
              title={icon}
              label={label}
              press={() =>
                pan([next.left + next.size / 2, next.top + next.size / 2])
              }
            />
          ))}
        </View>
      )}
      <Text style={s.body}>
        {town
          ? `${town.names[lang]} · ${town.lat.toFixed(3)}° N ${town.lon.toFixed(3)}° E`
          : copy[6]}
      </Text>
      <Text style={s.sub}>
        {copy[2]} ·{" "}
        {satellite ? "NASA Terra MODIS · 2025-01-20 · " : attribution + " · "}
        GeoNames · geoBoundaries / LGD
      </Text>
      {zone ? (
        detail ? (
          <>
            <Text style={s.sub}>
              {t[57]}: {new Date(detail.last_sync).toLocaleTimeString()}
              {detail.offline ? ` · ${t[44]}` : ""}
            </Text>
            <Text style={s.sub}>
              {t[35]} ({detail.advisories.length})
            </Text>
            {detail.advisories.length === 0 && (
              <Text style={s.sub}>{t[47]}</Text>
            )}
            {detail.advisories.map((a) => {
              const local = a.translations?.[lang] ?? {
                title: a.title,
                body: a.body,
              };
              return (
                <View key={a.id} style={s.card}>
                  <Text style={s.sub}>
                    {a.severity} · {a.status} · {etaText(a, t, lang)}
                  </Text>
                  <Text style={{ fontWeight: "700", fontSize: 16 }}>
                    {local.title}
                  </Text>
                  <Text style={s.body}>{local.body}</Text>
                  {a.estimated_completion_at && (
                    <Text style={s.sub}>
                      {t[59]}:{" "}
                      {new Date(a.estimated_completion_at).toLocaleString()}
                    </Text>
                  )}
                  {a.verified && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        Alert.alert(
                          t[39],
                          `${a.verified_label}\nUTC ${
                            a.verified_at
                              ? new Date(a.verified_at).toISOString()
                              : ""
                          }\n${
                            a.verified_at
                              ? new Date(a.verified_at).toLocaleString()
                              : ""
                          }\naudit ${a.audit_ref} · v${a.version}`,
                        )
                      }
                    >
                      <Text style={{ color: teal, fontWeight: "600" }}>
                        {t[39]}: {a.verified_label}
                      </Text>
                    </Pressable>
                  )}
                  {c.auth?.role === "citizen" ? (
                    <View style={s.row}>
                      <Button
                        title={`${t[40]} (${a.confirm_active_count})`}
                        primary={a.my_vote === "STILL_ACTIVE"}
                        disabled={!c.online || c.busy}
                        press={() => c.voteAdvisory(zone, a.id, "STILL_ACTIVE")}
                      />
                      <Button
                        title={`${t[41]} (${a.confirm_fixed_count})`}
                        primary={a.my_vote === "FIXED_CONFIRMED"}
                        disabled={!c.online || c.busy}
                        press={() =>
                          c.voteAdvisory(zone, a.id, "FIXED_CONFIRMED")
                        }
                      />
                    </View>
                  ) : (
                    <Text style={s.sub}>
                      {`${t[40]} (${a.confirm_active_count}) · ${t[41]} (${a.confirm_fixed_count})`}
                    </Text>
                  )}
                </View>
              );
            })}
            <Text style={s.sub}>{t[48]}</Text>
            {detail.clusters.length === 0 ? (
              <Text style={s.sub}>{t[60]}</Text>
            ) : (
              detail.clusters.map((cl) => (
                <View key={cl.category} style={s.card}>
                  <Text style={{ fontWeight: "700" }}>
                    {cl.label} · {cl.count}
                  </Text>
                  <Text style={s.sub}>
                    {statusLabel(cl.status_summary, lang)} · {t[59]}{" "}
                    {cl.earliest_demo_sla
                      ? new Date(cl.earliest_demo_sla).toLocaleString()
                      : "—"}
                  </Text>
                </View>
              ))
            )}
            {c.auth?.role === "citizen" && (
              <View style={s.row}>
                <Button
                  primary
                  title={`${t[50]} ${talukaName(zone, lang)}`}
                  press={() => onReport(zone)}
                />
                <Button
                  title={`${t[49]} ${talukaName(zone, lang)}`}
                  press={() => onAsk(zone)}
                />
              </View>
            )}
            <NewsPanel c={c} lang={lang} zone={detail.zone} />
            <Text style={s.sub}>
              {j(lang, "scopedReports")} ·{" "}
              {scoped.filter((r) => r.zone === zone).length}
            </Text>
            {scoped
              .filter((r) => r.zone === zone)
              .slice(0, 5)
              .map((r) => (
                <Chip
                  key={r.ref}
                  label={[
                    r.ref,
                    categoryText(r.category, lang),
                    statusLabel(r.state, lang),
                    !coordinates(r) ? intakeLabelSet(lang).unpinned : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  onPress={() => {
                    if (coordinates(r)) {
                      setReport(r.ref);
                      setExplore(true);
                    }
                  }}
                />
              ))}
            <AreaChart detail={detail} lang={lang} />
          </>
        ) : (
          <Text style={s.sub}>…</Text>
        )
      ) : (
        <Text style={s.sub}>{t[35]}</Text>
      )}
    </Sheet>
  );
}
export default function Home() {
  const [address, setAddress] = useState("");
  const [endpoint, connect] = useState(buildEndpoint);
  if (endpoint) return <Connected endpoint={endpoint} />;
  const origin = address.trim().replace(/\/$/, "");
  const valid = /^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(origin);
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        contentContainerStyle={[s.pad, { paddingTop: 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Image
          source={require("../icon.png")}
          style={{ height: 56, width: 56 }}
        />
        <Text style={s.heading}>Connect to CivicResolve</Text>
        <Banner />
        <Text style={s.body}>
          Enter the trusted HTTPS address from your demo organizer. Use sample
          data only.
        </Text>
        <TextInput
          value={address}
          onChangeText={setAddress}
          placeholder="https://…"
          accessibilityLabel="Demo server address"
          style={s.input}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          title="Continue"
          primary
          disabled={!valid}
          press={() => connect(origin)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
function Connected({ endpoint }: { endpoint: string }) {
  const [snow, setSnow] = useState(false);
  // Keep caches isolated even when two installations use the same account ID.
  const scope = (account: string) =>
    digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      JSON.stringify([endpoint, account]),
    );
  const c = useChat(endpoint, randomUUID, {
    load: async (account) => vault.load(await scope(account)),
    write: async (account, value) => vault.write(await scope(account), value),
  });

  const tg = useTelegram(c);
  const admin = c.auth?.role === "admin";
  const board = useAdminWorkspace(c);
  const [signup, register] = useState(false),
    [repeat, again] = useState("");
  useEffect(() => {
    if (c.auth) {
      register(false);
      again("");
      set("");
    }
  }, [c.auth]);
  const [a, set] = useState("citizen"),
    [p, password] = useState(""),
    [lang, locale] = useState<Locale>("en"),
    [sheet, show] = useState<
      "helpline" | "history" | "edit" | "photo" | "map" | "preferences" | null
    >(null),
    [mapZone, setMapZone] = useState(""),
    [activity, expand] = useState(false),
    [recording, record] = useState(false);
  const [retryAnalysis, retryPhoto] = useState<{
    chat: string;
    id: string;
    uri: string;
  }>();
  useEffect(() => {
    retryPhoto(undefined);
  }, [c.chat, c.auth]);
  const [tracking, setTracking] = useState("");
  const [dismissed, dismiss] = useState(0);
  const latest = c.unread.at(-1);
  useEffect(() => {
    dismiss(0);
  }, [c.auth]);
  useEffect(() => {
    let active = true;
    function openLink(url: string | null) {
      if (!active || !url) return;
      const target = trackingTarget(url);
      if (target.ref) {
        locale(target.lang);
        setTracking(target.ref);
      }
    }
    void Linking.getInitialURL()
      .then(openLink)
      .catch(() => {});
    const listener = Linking.addEventListener("url", ({ url }) =>
      openLink(url),
    );
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  const tracker = tracking ? (
    <Sheet close={() => setTracking("")}>
      <Tracking key={tracking} initial={tracking} c={c} lang={lang} />
    </Sheet>
  ) : null;
  const rec = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(rec, 150),
    reduced = useReducedMotion();
  const t = labels[lang],
    tl = threadLabels[lang],
    ticket = c.ticket,
    events = conversationEvents(c.events, c.chat);
  const chatTeams = useChatTeams(c, lang);
  function areaSummary(payload: Activity["payload"]) {
    return [
      t[48] + ": " + activeUpdates(payload),
      t[39] + ": " + (payload.verified_count ?? 0),
      payload.eta && t[59] + ": " + localDate(lang, payload.eta),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function speakUpdate(event: Activity) {
    if (event.kind === "region_status") {
      return speakText(
        talukaName(event.payload.zone ?? "", lang) +
          ". " +
          areaSummary(event.payload),
        lang,
      );
    }
    const note = historyNote(event, !!ticket);
    if (note && note !== "evidence") return speakText(j(lang, note), lang);
    return speakText(event.payload.text, event.payload.lang ?? lang);
  }
  const latestReply = events
    .filter((e) => e.kind === "message.delta" || e.kind === "region_status")
    .slice(-1)[0];
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const list = useRef<FlatList>(null);
  const spoken = useRef(0);
  useEffect(() => {
    spoken.current = latestReply?.seq ?? 0;
    return stopSpeaking;
  }, [c.chat, c.auth]);
  useEffect(() => {
    if (
      sheet === "helpline" ||
      !latestReply ||
      !c.voiceOut ||
      latestReply.seq === spoken.current
    )
      return;
    spoken.current = latestReply.seq;
    void speakUpdate(latestReply);
  }, [latestReply, c.voiceOut]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (mode) => {
      if (mode === "active") {
        c.markRead(c.chat);
        void c.sync();
      }
    });
    return () => listener.remove();
  }, [c.auth, c.chat]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      stopSpeaking();
    },
    [],
  );
  async function stop(cancel = false) {
    if (timer.current) clearTimeout(timer.current);
    record(false);
    await finishCapture(
      rec,
      cancel
        ? undefined
        : async (file) => {
            if (c.online && (await c.voice(file))) return;
            if (c.secure)
              c.storeAudio({ base64: await file.base64(), mime: "audio/mp4" });
            else throw Error(t[27]);
          },
    );
  }
  function mic() {
    if (recording) {
      void c.run(() => stop());
      return;
    }
    Alert.alert(
      t[19],
      "60 s · " +
        (c.online
          ? "Upload for local transcription"
          : "Encrypted pending recording"),
      [
        { text: t[15] },
        {
          text: t[19],
          onPress: () =>
            c.run(async () => {
              await startCapture(rec, 60);
              record(true);
              timer.current = setTimeout(() => void c.run(() => stop()), 58000);
            }),
        },
      ],
    );
  }
  async function analyze(done: { chat: string; id: string; uri: string }) {
    const ik = intakeLabelSet(lang);
    try {
      const result = await c.analyzePhoto(done.chat, done.id);
      await c.refresh();
      await c.sync();
      retryPhoto(undefined);
      if (result.provider === "off") {
        c.fail(ik.photoPrivateOff);
        return;
      }
      if (result.suggestion) {
        c.setThumbnail({ id: done.id, uri: done.uri });
        c.setVision({
          chat: done.chat,
          upload: done.id,
          provider: result.provider,
          model: result.model,
          suggestion: result.suggestion,
        });
        if (!result.missing?.length) show("edit");
      }
    } catch (error) {
      retryPhoto(done);
      throw error;
    }
  }
  async function photo(camera: boolean) {
    show(null);
    if (camera && !(await Photos.requestCameraPermissionsAsync()).granted)
      throw Error(t[27]);
    const result = await (
      camera ? Photos.launchCameraAsync : Photos.launchImageLibraryAsync
    )({ mediaTypes: ["images"], quality: 1, exif: true });
    if (result.canceled) return;
    const file = new File(result.assets[0].uri);
    if (
      file.size <= 0 ||
      file.size > 5000000 ||
      !["image/jpeg", "image/png"].includes(file.type)
    )
      throw Error("JPEG / PNG · 5 MB");
    const hash = Array.from(
      new Uint8Array(
        await digest(CryptoDigestAlgorithm.SHA256, await file.bytes()),
      ),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    const exif: Record<string, unknown> | null | undefined =
      result.assets[0].exif;
    const lat =
      Number(exif?.GPSLatitude) * (exif?.GPSLatitudeRef === "S" ? -1 : 1);
    const lon =
      Number(exif?.GPSLongitude) * (exif?.GPSLongitudeRef === "W" ? -1 : 1);
    const gps = validPin(lat, lon) ? { lat, lon } : undefined;
    const encoded = await file.base64();
    const scan = await c.request<PhotoCheck>("media/scan", { photo: encoded });
    const scanInfo = scanText(scan, lang).join("\n");
    if (scan.blocked) {
      Alert.alert(t[20], scanInfo);
      return;
    }
    const attachPhoto = async () =>
      c.upload(encoded, hash, file.type, file.size, lang, gps);
    const ik = intakeLabelSet(lang);
    const visionOn = c.online && !!c.models && c.models.vision_active !== "off";
    if (!visionOn) {
      Alert.alert(
        t[20],
        scanInfo +
          "\n\n" +
          (c.models?.photo_attempts_remaining === 0
            ? j(lang, "photoLimit")
            : ik.photoPrivateOff) +
          "\n" +
          ik.photoGpsNote,
        [
          { text: t[15] },
          {
            text: ik.photoPrivate,
            onPress: () =>
              c.run(async () => {
                await attachPhoto();
              }),
          },
        ],
      );
      return;
    }
    Alert.alert(
      ik.photoConsentTitle,
      scanInfo +
        "\n\n" +
        ik.photoConsentBody +
        "\n" +
        ik.photoGpsNote +
        "\n\n" +
        ik.photoConsentCheck,
      [
        { text: t[15] },
        {
          text: ik.photoPrivate,
          onPress: () =>
            c.run(async () => {
              await attachPhoto();
            }),
        },
        {
          text: ik.photoAnalyze,
          onPress: () =>
            c.run(async () => {
              const done = await attachPhoto();
              await analyze({ chat: done.chat, id: done.id, uri: file.uri });
            }),
        },
      ],
    );
  }
  function select(id: string) {
    expand(false);
    c.select(id);
    c.type("");
    show(null);
  }
  function askZone(z: string) {
    show(null);
    void c.regionPrompt(z, "ask", lang);
  }
  function reportZone(z: string) {
    show(null);
    void c.regionPrompt(z, "report", lang);
  }
  const locales = { en: "English", mr: "मराठी", hi: "हिन्दी" };
  const language = (
    <View style={s.language}>
      {(["en", "mr", "hi"] as const).map((code) => (
        <Pressable
          key={code}
          accessibilityRole="button"
          accessibilityState={{ selected: lang === code }}
          onPress={() => locale(code)}
          style={[s.langOption, lang === code && { backgroundColor: "white" }]}
        >
          <Text
            style={{
              fontWeight: "700",
              fontSize: 15,
              color: lang === code ? teal : "#526765",
            }}
          >
            {locales[code]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  const pending = c.pending.find((x) => x.op.local === c.chat);
  const chips = quickChips(
    c.current?.draft,
    c.catalog?.items ?? [],
    c.current?.draft.lang || lang,
  );
  const error = c.error ? (
    <Text accessibilityRole="alert" style={{ color: "#982722", padding: 8 }}>
      {c.auth
        ? localizeError(c.error, lang, c.errorCode)
        : signInError(lang, c.error)}
    </Text>
  ) : null;
  if (!c.auth)
    return (
      <SafeAreaView style={s.page}>
        {tracker}
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            s.pad,
            {
              width: "100%",
              maxWidth: 520,
              alignSelf: "center",
              paddingBottom: 34,
            },
          ]}
        >
          <View style={s.row}>
            <Image
              source={require("../icon.png")}
              style={{ height: 36, width: 36 }}
            />
            <Text style={s.heading}>CivicResolve</Text>
          </View>
          {!signup && !c.mfaRequired && <Banner />}
          {language}
          {c.mfaRequired ? (
            <>
              <Text accessibilityRole="header" style={s.heading}>
                {j(lang, "otpTitle")}
              </Text>
              <View style={s.card}>
                <Text style={s.fieldLabel}>{j(lang, "otpDemo")}</Text>
                <Text style={s.body}>{j(lang, "otpHelp")}</Text>
              </View>
              <Text style={s.fieldLabel}>{j(lang, "otpLabel")}</Text>
              <TextInput
                key="otp"
                autoFocus
                accessibilityLabel={j(lang, "otpLabel")}
                style={[
                  s.input,
                  { letterSpacing: 6, textAlign: "center", fontSize: 22 },
                ]}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                editable={!c.busy}
                value={c.otp}
                onChangeText={c.enterOtp}
              />
              {error}
              <Button
                primary
                title={j(lang, "otpVerify")}
                disabled={c.busy || c.otp.length !== 6}
                press={() => void c.verifyMfa()}
              />
              <Button
                disabled={c.busy}
                title={j(lang, "back")}
                press={c.cancelMfa}
              />
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={s.heading}>
                {signup ? j(lang, "create") : t[4]}
              </Text>
              {signup && <Text style={s.sub}>{j(lang, "help")}</Text>}
              <Text style={s.fieldLabel}>{t[22]}</Text>
              <TextInput
                style={s.input}
                accessibilityLabel={t[22]}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                value={a}
                onChangeText={set}
              />
              <Text style={s.fieldLabel}>{t[21]}</Text>
              <TextInput
                style={s.input}
                accessibilityLabel={t[21]}
                autoComplete={signup ? "new-password" : "current-password"}
                secureTextEntry
                value={p}
                onChangeText={password}
              />
              {signup && (
                <>
                  <TextInput
                    style={s.input}
                    accessibilityLabel={j(lang, "repeat")}
                    placeholder={j(lang, "repeat")}
                    secureTextEntry
                    value={repeat}
                    onChangeText={again}
                  />
                </>
              )}
              {error}
              {signup && !!repeat && repeat !== p && (
                <Text accessibilityRole="alert">{j(lang, "mismatch")}</Text>
              )}
              <Button
                primary
                title={signup ? j(lang, "submit") : t[4]}
                disabled={
                  c.busy ||
                  !endpoint ||
                  !a.trim() ||
                  !p ||
                  (signup && repeat !== p)
                }
                press={() => {
                  void c.signin(a, p, signup, repeat);
                  again("");
                  password("");
                }}
              />
              <Button
                disabled={c.busy}
                title={j(lang, signup ? "back" : "create")}
                press={() => {
                  register(!signup);
                  set("");
                  again("");
                  password("");
                  c.fail("");
                }}
              />
            </>
          )}
          <View style={s.card}>
            <Tracking c={c} lang={lang} />
          </View>
          <Text style={s.sub}>Synthetic demo · {endpoint}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={s.page}>
      {tracker}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={s.bar}>
          {c.auth.role === "citizen" && c.catalog?.lab && (
            <Button
              title={c.simulated ? j(lang, "online") : t[28]}
              press={c.simulateOffline}
            />
          )}
          <Tool name="history" label={t[12]} press={() => show("history")} />
          {c.auth.role === "citizen" && (
            <View>
              <Tool
                name="bell"
                label={
                  j(lang, "bell") +
                  " · " +
                  j(lang, "unread") +
                  " " +
                  c.unread.length
                }
                disabled={!latest}
                press={() => latest && select(latest.chat)}
              />
              {latest && (
                <Text
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    backgroundColor: teal,
                    color: "white",
                    borderRadius: 10,
                    paddingHorizontal: 5,
                    fontSize: 12,
                  }}
                >
                  {c.unread.length}
                </Text>
              )}
            </View>
          )}
          <Text style={s.brand} numberOfLines={1} adjustsFontSizeToFit>
            CivicResolve
          </Text>
          {c.auth.role === "citizen" && <Community c={c} lang={lang} coin />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              locales[lang] + " · " + voiceLabel("autoSpeak", lang)
            }
            onPress={() => show("preferences")}
            style={s.tool}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: teal, fontWeight: "700", fontSize: 15 }}
            >
              {lang === "en" ? "EN" : locales[lang]}
            </Text>
          </Pressable>
          <Tool
            name="map"
            label={t[52]}
            press={() => {
              setMapZone("");
              show("map");
            }}
          />
          {c.auth.role === "citizen" && (
            <Tool name="plus" label={t[0]} primary press={() => select("")} />
          )}
        </View>
        {c.caseAlert && c.caseAlert.seq > dismissed ? (
          <View
            style={[
              s.row,
              { backgroundColor: "#ddf6ee", paddingHorizontal: 12 },
            ]}
          >
            <Text
              accessibilityLiveRegion="polite"
              style={[s.body, { flex: 1 }]}
            >
              {c.caseAlert.kind === "hotspot.report"
                ? reportLabels(lang).received + " · " + c.caseAlert.payload.zone
                : c.caseAlert.payload.text}
            </Text>
            <Tool
              name="close"
              label={j(lang, "dismiss")}
              press={() => dismiss(c.caseAlert!.seq)}
            />
          </View>
        ) : (
          latest &&
          latest.seq > dismissed && (
            <View
              style={[
                s.row,
                { backgroundColor: "#ddf6ee", paddingHorizontal: 12 },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => select(latest.chat)}
                style={{ flex: 1 }}
              >
                <Text accessibilityLiveRegion="polite" style={s.body}>
                  {j(lang, notificationKind(latest)!)}
                  {latest.payload.ref && " · " + latest.payload.ref}
                </Text>
              </Pressable>
              <Tool
                name="close"
                label={j(lang, "dismiss")}
                press={() => dismiss(latest.seq)}
              />
            </View>
          )
        )}
        <Text style={s.status}>
          {c.online
            ? "● " + j(lang, "online")
            : t[28] + " · " + new Date(c.stamp).toLocaleString()}{" "}
          · {j(lang, c.secure ? "secure" : "local")}
        </Text>
        {error}
        {c.auth.role === "local_leader" ? (
          <ScrollView contentContainerStyle={s.pad}>
            <Text style={s.heading}>{communityText(lang)("recognition")}</Text>
            <RepairPanel c={c} lang={lang} />
          </ScrollView>
        ) : c.auth.role !== "citizen" ? (
          <OfficerMap
            key={c.auth.account}
            c={c}
            lang={lang}
            scope={board.scope}
            header={
              <>
                <Lab {...{ c, lang }} />{" "}
                {admin && <AdminPanel board={board} lang={lang} />}
              </>
            }
            tools={
              <>
                <Text style={s.heading}>{j(lang, "queue")}</Text>
                <Community c={c} lang={lang} />
                {c.auth.role === "district" && (
                  <Text style={s.sub}>{j(lang, "districtOffice")}</Text>
                )}
                {c.auth.role === "department_head" && (
                  <Text style={s.sub}>
                    {j(lang, "departmentHead")} · {c.auth.dept}
                  </Text>
                )}
                {admin && (
                  <Text style={s.sub}>{j(lang, "adminOperations")}</Text>
                )}
              </>
            }
          >
            {(r, close) => (
              <Sheet key={r.ref} close={close}>
                <View key={r.ref} style={s.card}>
                  <Text style={{ color: teal, fontWeight: "700" }}>
                    {statusLabel(r.state, lang)} · {talukaName(r.zone, lang)}
                  </Text>
                  <Text selectable style={s.sub}>
                    {r.ref} · {categoryText(r.category, lang)}
                  </Text>
                  {r.sla && (
                    <DeadlineCard
                      key={r.ref + r.episode + r.sla.step + r.version}
                      c={c}
                      r={r}
                      lang={lang}
                    />
                  )}
                  {r.oversight ? (
                    <>
                      <Text style={s.sub}>
                        {j(lang, "due")} · {localDate(lang, r.deadline)}
                      </Text>
                      <PolicyCase {...{ c, lang, r }} />
                    </>
                  ) : (
                    <>
                      <Text style={s.body}>{r.description}</Text>
                      {admin && (
                        <RoutingPanel board={board} lang={lang} c={c} r={r} />
                      )}
                      <Text style={s.sub}>
                        {r.supporters ?? 1}{" "}
                        {j(
                          lang,
                          (r.supporters ?? 1) === 1 ? "report" : "reports",
                        )}{" "}
                        · {j(lang, "priority")}{" "}
                        {r.priority ?? j(lang, "pending")}
                      </Text>
                      {!["CLOSED", "RESOLVED"].includes(r.state) && (
                        <Text style={s.sub}>
                          {j(
                            lang,
                            Date.parse(r.deadline) < Date.now()
                              ? "overdue"
                              : "due",
                          )}{" "}
                          · {localDate(lang, r.deadline)}
                        </Text>
                      )}
                      {r.state === "REOPENED" && r.closure_alert && (
                        <Text>{statusLabel(r.state, lang)}</Text>
                      )}
                      {r.state === "IN_PROGRESS" &&
                        !r.sla?.needs_update &&
                        !r.sla?.needs_review && (
                          <Estimate c={c} r={r} lang={lang} />
                        )}
                      {r.state === "IN_PROGRESS" &&
                        !r.sla?.needs_update &&
                        !r.sla?.needs_review &&
                        r.evidence_mode !== "officer_note" && (
                          <CompletionCard c={c} r={r} lang={lang} />
                        )}
                      {r.state === "RESOLVED" && (
                        <Button
                          title={intakeLabelSet(lang).withdraw}
                          press={() =>
                            Alert.alert(
                              intakeLabelSet(lang).withdraw,
                              intakeLabelSet(lang).withdrawHint,
                              [
                                { text: t[15] },
                                {
                                  text: intakeLabelSet(lang).withdraw,
                                  onPress: () => void c.action(r, "reopen"),
                                },
                              ],
                            )
                          }
                        />
                      )}
                      {!r.oversight && <StaffProof c={c} r={r} lang={lang} />}
                      <Passport c={c} r={r} lang={lang} />
                      {r.duplicate &&
                        !r.incident &&
                        r.state === "HUMAN_REVIEW" && (
                          <Button
                            title={j(lang, "approveGroup")}
                            press={() => c.action(r, "link")}
                          />
                        )}
                      {["HUMAN_REVIEW", "ASSIGNED", "REOPENED"].includes(
                        r.state,
                      ) && (
                        <Button
                          title={j(lang, "start")}
                          press={() => c.action(r, "review")}
                        />
                      )}
                      <PolicyCase {...{ c, lang, r }} />
                      <CaseThread c={c} t={t} lang={lang} r={r} role="staff" />
                    </>
                  )}
                </View>
              </Sheet>
            )}
          </OfficerMap>
        ) : (
          <>
            <FlatList
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              key={ticket?.ref ?? c.chat}
              ref={list}
              contentContainerStyle={s.pad}
              data={ticket && !activity ? [] : events}
              keyExtractor={(e) => String(e.seq)}
              onContentSizeChange={() =>
                !ticket &&
                c.chat &&
                list.current?.scrollToEnd({ animated: !reduced })
              }
              ListHeaderComponent={
                ticket ? (
                  <View style={{ gap: 12 }}>
                    <CaseReview c={c} lang={lang} r={ticket} />
                    {events.length > 0 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: activity }}
                        style={[
                          s.button,
                          s.row,
                          { justifyContent: "space-between" },
                        ]}
                        onPress={() => expand(!activity)}
                      >
                        <Text style={[s.fieldLabel, { flex: 1 }]}>
                          {j(lang, "conversation")}
                        </Text>
                        <Text style={s.body}>{activity ? "−" : "+"}</Text>
                      </Pressable>
                    )}
                  </View>
                ) : !c.chat ? (
                  <View style={{ gap: 10 }}>
                    <Banner />
                    <Button
                      title="Helpline Call (Demo)"
                      disabled={recording || c.busy}
                      press={() => show("helpline")}
                    />
                    <Text
                      accessibilityRole="header"
                      style={[s.heading, { marginVertical: 5 }]}
                    >
                      {welcome[lang]}
                    </Text>
                    {homeActions(
                      c,
                      lang,
                      (z) => {
                        setMapZone(z);
                        show("map");
                      },
                      select,
                    ).map((action) => (
                      <Pressable
                        accessibilityRole="button"
                        key={action.kind}
                        disabled={c.busy}
                        style={({ pressed }) => [
                          s.action,
                          pressed && { backgroundColor: "#e7f4f0" },
                        ]}
                        onPress={action.run}
                      >
                        <View
                          style={[
                            s.actionIcon,
                            { backgroundColor: accents[action.kind][0] },
                          ]}
                        >
                          <Icon
                            name={action.kind}
                            color={accents[action.kind][1]}
                          />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[s.body, { fontWeight: "700" }]}>
                            {action.title}
                          </Text>
                          <Text style={s.sub}>{action.detail}</Text>
                        </View>
                        <Icon name="next" color="#64817e" />
                      </Pressable>
                    ))}
                  </View>
                ) : null
              }
              renderItem={({ item: e }: { item: Activity }) => {
                const note = historyNote(e, !!ticket);
                if (note)
                  return (
                    <View style={s.note}>
                      <Text style={s.fieldLabel}>
                        {note === "evidence"
                          ? milestone(lang, "Evidence received for review")
                          : j(lang, note)}
                      </Text>
                      <Text style={s.meta}>{localDate(lang, e.at)}</Text>
                    </View>
                  );
                const own =
                  e.kind === "message" ||
                  (e.kind === "case.message" && e.payload.sender === "citizen");
                const officer = e.kind === "case.message" && !own;
                const listen = (
                  <Tool
                    name="sound"
                    label={voiceLabel("speak", lang)}
                    press={() => void speakUpdate(e)}
                  />
                );
                if (e.kind === "news_items")
                  return (
                    <View style={{ gap: 8 }}>
                      {e.payload.items?.slice(0, 5).map((n) => (
                        <View key={n.id} style={s.card}>
                          <Text style={s.sub}>
                            {newsLabel(n, lang)} ·{" "}
                            {talukaName(n.zone || e.payload.zone || "", lang)}{" "}
                            {n.category && categoryText(n.category, lang)}
                          </Text>
                          <Text style={s.fieldLabel}>{n.title}</Text>
                          <Text>{n.snippet || n.summary}</Text>
                          <Text style={s.sub}>
                            {n.source_name} · {n.published_at?.slice(0, 10)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  );
                return e.kind === "region_status" ? (
                  <View style={s.card}>
                    <View style={s.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.sub}>
                          {t[35]} · {t[58]}
                        </Text>
                        <Text
                          style={[s.body, { fontWeight: "700", fontSize: 18 }]}
                        >
                          {talukaName(e.payload.zone ?? "", lang)}
                        </Text>
                      </View>
                      {listen}
                    </View>
                    <Text style={s.sub}>{areaSummary(e.payload)}</Text>
                    <View style={s.row}>
                      <Button
                        primary
                        title={t[61]}
                        press={() => {
                          setMapZone(e.payload.zone ?? "");
                          show("map");
                        }}
                      />
                      <Button
                        title={t[42]}
                        press={() => reportZone(e.payload.zone ?? "")}
                      />
                    </View>
                  </View>
                ) : e.kind === "case.callback_request" ? (
                  <View style={s.card}>
                    <Text style={threadStyles.note}>
                      {tl.requestSent}: {e.payload.text}
                    </Text>
                  </View>
                ) : e.kind === "case.callback_shared" ? (
                  <View style={s.card}>
                    <Text style={threadStyles.note}>
                      {tl.contactShared} · {tl.expiry}
                    </Text>
                  </View>
                ) : e.kind === "case.callback_revoked" ? (
                  <View style={s.card}>
                    <Text style={threadStyles.note}>{tl.contactRevoked}</Text>
                  </View>
                ) : e.kind === "case.escalated" ? (
                  <View style={s.card}>
                    <Text style={threadStyles.note}>
                      {tl.escalated}: {e.payload.text}
                    </Text>
                  </View>
                ) : (
                  <Animated.View
                    entering={reduced ? undefined : FadeIn.duration(170)}
                    style={[
                      s.bubble,
                      own && s.ownBubble,
                      officer && s.officerBubble,
                    ]}
                  >
                    {(ticket || officer) && (
                      <View style={s.row}>
                        <Text style={s.fieldLabel}>
                          {own
                            ? j(lang, "you")
                            : officer
                              ? j(lang, "officerName")
                              : "CivicResolve"}
                        </Text>
                        <Text style={s.meta}>{localDate(lang, e.at)}</Text>
                      </View>
                    )}
                    {!ticket &&
                      e.kind === "message.delta" &&
                      !!modeLabel(e.payload.mode, lang) && (
                        <Text
                          style={[
                            s.meta,
                            {
                              alignSelf: "flex-start",
                              color: teal,
                              fontWeight: "700",
                              marginBottom: 2,
                            },
                          ]}
                        >
                          {modeLabel(e.payload.mode, lang)}
                        </Text>
                      )}
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Text selectable style={[s.body, { flexShrink: 1 }]}>
                        {e.payload.text}
                      </Text>
                      {e.kind === "message.delta" && listen}
                    </View>
                  </Animated.View>
                );
              }}
              ListFooterComponent={
                <View style={{ gap: 10 }}>
                  {c.busy && <Orb active />}
                  {chatTeams && (
                    <View style={s.card}>
                      <Text style={s.fieldLabel}>{chatTeams.heading}</Text>
                      {chatTeams.items.map((item) => (
                        <Button
                          key={item.service}
                          title={(item.checked ? "✓ " : "○ ") + item.label}
                          disabled={chatTeams.disabled || item.primary}
                          press={item.toggle}
                        />
                      ))}
                      <Text style={s.sub}>{chatTeams.hint}</Text>
                      {!chatTeams.saved && (
                        <Button
                          primary
                          disabled={chatTeams.disabled}
                          title={chatTeams.action}
                          press={chatTeams.save}
                        />
                      )}
                    </View>
                  )}
                  {!ticket &&
                    !pending &&
                    c.current &&
                    needsAreaPin(c.current.draft, c.catalog?.items) && (
                      <ChatLocation
                        key={c.chat}
                        c={c}
                        lang={c.current.draft.lang || lang}
                      />
                    )}
                  {!!c.chat && !ticket && !!c.current?.version && !pending && (
                    <Button
                      primary
                      title={c.isLocal ? t[18] : t[16]}
                      press={() => {
                        Keyboard.dismiss();
                        show("edit");
                      }}
                    />
                  )}
                  {pending && (
                    <View style={s.card}>
                      <Text selectable>
                        {pending.status === "pending"
                          ? t[14]
                          : j(
                              lang,
                              pending.status === "conflict"
                                ? "syncConflict"
                                : pending.status === "failed"
                                  ? "syncFailed"
                                  : "syncing",
                            )}
                      </Text>
                      {pending.status === "conflict" && (
                        <Button
                          title={t[16]}
                          press={() => c.resolveConflict(c.chat)}
                        />
                      )}
                    </View>
                  )}
                  {!ticket && c.current?.version && !pending ? (
                    <JoinReport c={c} lang={lang} />
                  ) : null}
                </View>
              }
            />
            {!ticket && (
              <>
                {retryAnalysis && retryAnalysis.chat === c.chat && (
                  <Button
                    title={intakeLabelSet(lang).photoFailed + " · " + t[25]}
                    disabled={!c.online || c.busy}
                    press={() => c.run(() => analyze(retryAnalysis))}
                  />
                )}
                {c.audio && (
                  <Button
                    title="Transcribe saved audio"
                    press={() =>
                      c.run(async () => {
                        const file = new File(
                          Paths.cache,
                          randomUUID() + ".m4a",
                        );
                        try {
                          file.write(c.audio!.base64, { encoding: "base64" });
                          await c.voice(file);
                        } finally {
                          if (file.exists) file.delete();
                        }
                      })
                    }
                  />
                )}
                {recording && (
                  <View style={s.row}>
                    <View
                      style={{
                        height: 8,
                        width: Math.max(
                          4,
                          Math.min(140, (state.metering ?? -70) * 2 + 140),
                        ),
                        backgroundColor: teal,
                      }}
                    />
                    <Button
                      title={t[15]}
                      press={() => c.run(() => stop(true))}
                    />
                  </View>
                )}
                <View style={{ padding: 10, gap: 6 }}>
                  {!ticket && !pending && c.current && (
                    <LiveProgressPill
                      draft={c.current.draft}
                      lang={lang}
                      onPress={() => {
                        Keyboard.dismiss();
                        show("edit");
                      }}
                    />
                  )}
                  {snow && !reduced && <ComposerSnow />}
                  {!ticket &&
                    !pending &&
                    !!c.current?.draft?.missing?.length &&
                    chips.length > 0 && (
                      <ScrollView
                        horizontal
                        keyboardShouldPersistTaps="handled"
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={s.chipRow}
                        key={chips[0].field}
                        accessibilityLabel={voiceLabel("quickFill", lang)}
                      >
                        {chips.map((chip) => (
                          <Button
                            key={chip.field + chip.text}
                            title={chip.label}
                            disabled={c.busy}
                            press={() => void c.answerChip(chip)}
                          />
                        ))}
                      </ScrollView>
                    )}
                  <View style={s.composer}>
                    <TextInput
                      multiline
                      placeholderTextColor="#526765"
                      style={s.message}
                      value={c.text}
                      onChangeText={c.type}
                      accessibilityLabel={t[9]}
                      placeholder={j(lang, "message")}
                    />
                    <View style={s.row}>
                      <Tool
                        name="photo"
                        label={t[20]}
                        disabled={!c.online}
                        press={() => show("photo")}
                      />
                      <Button
                        label={recording ? t[29] : t[19]}
                        title={recording ? t[29] : j(lang, "voice")}
                        disabled={!c.online && !c.secure}
                        press={mic}
                      />
                      <View style={{ flex: 1 }} />
                      <Tool
                        name="send"
                        primary
                        disabled={!c.text.trim() || c.busy}
                        label={t[1]}
                        press={() => {
                          Keyboard.dismiss();
                          void c.send();
                        }}
                      />
                    </View>
                  </View>
                </View>
              </>
            )}
          </>
        )}
        {sheet === "helpline" && c.auth.role === "citizen" && (
          <HelplineCall
            c={c}
            lang={lang}
            recorder={rec}
            close={() => show(null)}
            review={(language) => {
              locale(language);
              expand(false);
              show("edit");
            }}
            openCase={(chatId, language) => {
              locale(language);
              show(null);
              select(chatId);
            }}
          />
        )}
        {sheet === "edit" && c.current && (
          <Editor
            key={c.chat}
            c={c}
            t={t}
            lang={lang}
            close={() => show(null)}
          />
        )}
        {sheet === "photo" && (
          <Sheet close={() => show(null)}>
            <Button
              title={{ en: "Camera", mr: "कॅमेरा", hi: "कैमरा" }[lang]}
              press={() => c.run(() => photo(true))}
            />
            <Button
              title={{ en: "Photos", mr: "फोटो", hi: "फ़ोटो" }[lang]}
              press={() => c.run(() => photo(false))}
            />
          </Sheet>
        )}
        {sheet === "preferences" && (
          <Sheet close={() => show(null)}>
            {language}
            {tg.bot && (
              <>
                <Button
                  disabled={c.busy}
                  title={j(
                    lang,
                    tg.connected
                      ? "telegramStop"
                      : tg.code
                        ? "telegramCancel"
                        : "telegramLink",
                  )}
                  press={tg.toggle}
                />
                {!!tg.code && (
                  <View style={s.card}>
                    <Text style={s.body}>@{tg.bot}</Text>
                    <Text style={s.sub}>{j(lang, "telegramInfo")}</Text>
                    <Text selectable style={s.body}>
                      /link {tg.code}
                    </Text>
                    <Button
                      title="Telegram"
                      press={() =>
                        void Linking.openURL("https://t.me/" + tg.bot).catch(
                          () => c.fail("@" + tg.bot),
                        )
                      }
                    />
                  </View>
                )}
              </>
            )}
            <Button
              title={voiceLabel("autoSpeak", lang) + (c.voiceOut ? " ✓" : "")}
              primary={c.voiceOut}
              press={() => {
                if (c.voiceOut) stopSpeaking();
                else spoken.current = latestReply?.seq ?? 0;
                c.setVoiceOut(!c.voiceOut);
              }}
            />
            <Button
              title={mapCopy[lang][7] + (snow ? " ✓" : "")}
              primary={snow}
              press={() => setSnow(!snow)}
            />
          </Sheet>
        )}
        {sheet === "history" && (
          <Sheet close={() => show(null)}>
            <Text style={s.heading}>{t[12]}</Text>
            <Button
              title="Helpline Call (Demo)"
              disabled={recording || c.busy}
              press={() => show("helpline")}
            />
            <Community c={c} lang={lang} />
            <Tracking lang={lang} c={c} />
            {c.history.map((h) => {
              const linked = c.cases.find((x) => x.chat === h.chat);
              return (
                <Button
                  key={h.chat}
                  title={
                    (c.pending.some((x) => x.op.local === h.chat)
                      ? t[14] + " · "
                      : "") +
                    (h.draft.channel === "helpline_sim"
                      ? helplineBadge(lang) + " · "
                      : "") +
                    (h.draft.description ||
                      (c.events.some(
                        (e) => e.chat === h.chat && e.kind === "evidence",
                      )
                        ? j(lang, "photoDraft")
                        : h.draft.zone || t[0])) +
                    (linked
                      ? " (" +
                        linked.ref.slice(-6) +
                        " · " +
                        statusLabel(linked.state, lang) +
                        ")"
                      : "")
                  }
                  press={() => select(h.chat)}
                />
              );
            })}
            <Button
              title={t[13]}
              press={() => {
                if (recording) void stop(true).catch(() => {});
                show(null);
                stopSpeaking();
                c.logout();
              }}
            />
          </Sheet>
        )}
        {sheet === "map" && (
          <MapSheet
            c={c}
            t={t}
            lang={lang}
            initialZone={mapZone}
            close={() => show(null)}
            onAsk={askZone}
            onReport={reportZone}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Passport({ c, r, lang }: { c: Client; r: Ticket; lang: Locale }) {
  const { rows, toggle } = usePassport(c, r);
  const [detail, showDetail] = useState<string>();
  const notes = reviewNotes(r, lang);
  return (
    <View style={{ gap: 10 }}>
      {!!notes && <Text style={s.body}>{notes}</Text>}
      <Button
        title={"Decision Passport " + (rows ? "−" : "+")}
        press={() => {
          showDetail(undefined);
          toggle();
        }}
      />
      {rows?.map((e) => {
        const view = passportView(e, lang);
        const expanded = detail === e.id;
        return (
          <View key={e.id} style={[s.card, { gap: 6, padding: 12 }]}>
            <Text style={[s.body, { fontWeight: "700" }]}>
              #{e.seq} · {view.title}
            </Text>
            {!!(view.outcome || view.flags.length) && (
              <Text style={{ color: teal, fontWeight: "600" }}>
                {[view.outcome, ...view.flags].filter(Boolean).join(" · ")}
              </Text>
            )}
            <Text style={s.sub}>
              {view.actor} · {localDate(lang, e.at)}
            </Text>
            {!!view.rationale && <Text style={s.body}>{view.rationale}</Text>}
            <Button
              title={j(lang, "activity") + (expanded ? " −" : " +")}
              press={() => showDetail(expanded ? undefined : e.id)}
            />
            {expanded &&
              view.fields.map(([key, value]) => (
                <View key={key}>
                  <Text style={[s.sub, { fontWeight: "600" }]}>{key}</Text>
                  <Text selectable style={s.sub}>
                    {value}
                  </Text>
                </View>
              ))}
          </View>
        );
      })}
    </View>
  );
}
