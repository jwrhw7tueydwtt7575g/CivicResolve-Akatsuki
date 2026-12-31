import { CivicMap, Chip } from "./CivicMap";
import { ScrollView, Modal, Image } from "react-native";
import { StreetLayer } from "./StreetLayer";
import { focusMap } from "@civic/design/mapTiles";
import { useStreets, useCurrentLocation } from "@civic/design/useMap";
import { locate } from "./location";
import { useEffect, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Linking from "expo-linking";

import Svg, { G, Text as SvgText, Circle, Path } from "react-native-svg";
import {
  useCandidates,
  type Client,
  type Draft,
  type MatchCandidate,
  useNews,
  safeArticle,
  type VisionSuggestion,
} from "@civic/contracts";
import {
  labels,
  statusLabel,
  advisoryState,
  categoryText,
  attribution,
  draftCompletion,
  intakeLabelSet,
  nandedTalukas,
  pinPath,
  initialPinFrame,
  pinControls,
  projectLatLon,
  resolvePin,
  resolveTaluka,
  unprojectPoint,
  urgencyText,
  validPin,
  zoneText,
  type Locale,
} from "@civic/design";

export type PinValue = {
  lat: number | null;
  lon: number | null;
  zone: string;
  precision: string | null;
  locality: string;
};

const teal = "#00675d";

export function LiveProgressPill({
  draft,
  lang,
  onPress,
}: {
  draft: Partial<Draft>;
  lang: Locale;
  onPress: () => void;
}) {
  const k = intakeLabelSet(lang);
  const p = draftCompletion(draft);
  const next = p.missing[0]
    ? k[(p.missing[0] === "zone" ? "area" : p.missing[0]) as keyof typeof k]
    : k.accept;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${k.draftTitle} · ${p.percent}%`}
      onPress={onPress}
      style={styles.pill}
    >
      <View style={styles.pillBar}>
        <View style={[styles.pillFill, { width: `${p.percent}%` }]} />
      </View>
      <Text style={styles.pillText}>
        {k.draftTitle} · {p.filled}/{p.total} · {p.percent}%
      </Text>
      <Text style={styles.pillNext} numberOfLines={1}>
        {next} ›
      </Text>
    </Pressable>
  );
}

export function PinPicker({
  c,
  lang,
  value,
  onPick,
  onLocality,
  inline = false,
}: {
  c: Client;
  lang: Locale;
  value: PinValue;
  onPick: (next: Partial<PinValue>) => void;
  inline?: boolean;
  onLocality: (text: string) => void;
}) {
  const k = intakeLabelSet(lang);
  const [size, setSize] = useState(280);
  const [error, setError] = useState("");
  const [frame, setFrame] = useState(() =>
    value.lat != null && value.lon != null
      ? focusMap(...projectLatLon(value.lat, value.lon))
      : initialPinFrame,
  );
  const town = nandedTalukas.find((t) => t.zone === value.zone);
  // Frame a zone without fabricating a pin. Do not recenter during manual dragging.
  useEffect(() => {
    if (value.lat != null && value.lon != null) {
      if (value.precision === "gps")
        setFrame(focusMap(...projectLatLon(value.lat, value.lon), 7.8125));
    } else setFrame(town ? focusMap(town.x, town.y, 31.25) : initialPinFrame);
  }, [town, value.lat, value.lon, value.precision]);
  const [expanded, expand] = useState(false);
  const point =
    value.lat != null && value.lon != null
      ? { lat: value.lat, lon: value.lon }
      : undefined;
  const large = expanded && (
    <CivicMap
      lang={lang}
      online={c.online}
      spot={point}
      area={town}
      markers={
        point
          ? [
              {
                ...point,
                id: "draft",
                symbol: "•",
                label: k.draftPin,
                color: "#a11f27",
              },
            ]
          : []
      }
      onPick={(tag) => {
        const zone = resolvePin(tag.lat, tag.lon);
        if (!zone) return;
        measure(tag.accuracy_m);
        setFrame(focusMap(...projectLatLon(tag.lat, tag.lon), 3.90625));
        onPick({
          lat: tag.lat,
          lon: tag.lon,
          zone,
          precision: tag.location_source === "gps" ? "gps" : "pin",
        });
      }}
    />
  );
  const [query, setQuery] = useState("");
  const streets = useStreets();
  const matches = streets?.placeSearch(query, lang) ?? [];
  const device = useCurrentLocation(lang, locate);
  const [accuracy, measure] = useState<number | null>();
  const [inspected, setInspected] = useState("");
  const hasPin = value.lat != null && value.lon != null;
  const own =
    hasPin && value.lat != null && value.lon != null
      ? projectLatLon(value.lat, value.lon)
      : null;
  const clusters =
    !inline && c.region && c.region.zone === value.zone
      ? (c.region.pins ?? [])
      : [];
  useEffect(() => {
    setInspected("");
    if (!inline && value.zone && c.online) void c.loadRegion(value.zone);
  }, [value.zone, c.online]);
  function pickAt(x: number, y: number) {
    const zone = resolveTaluka(x, y);
    if (!zone) {
      setError(k.outsideDistrict);
      return;
    }
    const [lat, lon] = unprojectPoint(x, y);
    if (!validPin(lat, lon)) {
      setError(k.outsideDistrict);
      return;
    }
    setError("");
    onPick({
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      zone,
      precision: "pin",
    });
  }
  const side = Math.min(size, 380);
  function touch(e: GestureResponderEvent) {
    const { locationX, locationY } = e.nativeEvent;
    const x = locationX - (size - side) / 2;
    if (x < 0 || x > side || locationY < 0 || locationY > side) return;
    const px = frame.left + (x * frame.size) / side,
      py = frame.top + (locationY * frame.size) / side;
    const hit = clusters.find((p) => {
      const [cx, cy] = projectLatLon(p.lat, p.lon);
      return Math.hypot(px - cx, py - cy) < (34 * frame.size) / 1000;
    });
    if (hit) {
      setInspected(hit.label + " · " + hit.count + " · " + hit.status_summary);
      return;
    }
    pickAt(px, py);
  }
  function gps() {
    setError("");
    void device.gps(({ lat, lon, accuracy_m }, zone) => {
      measure(accuracy_m);
      setFrame(focusMap(...projectLatLon(lat, lon), 3.90625));
      onPick({ lat, lon, zone, precision: "gps" });
    });
  }
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>
        {k.pinTitle}
        {device.error && <Text>{device.error}</Text>}
        {value.precision === "gps" &&
          accuracy != null &&
          " ±" + Math.round(accuracy) + " m"}
      </Text>
      <Text style={styles.sub}>{k.pinHint}</Text>
      <TextInput
        style={styles.input}
        placeholder={k.placeSearch}
        accessibilityLabel={k.placeSearch}
        value={query}
        onChangeText={setQuery}
      />
      {matches.map(({ x, y, label, rank }) => (
        <Pressable
          accessibilityRole="button"
          style={styles.btn}
          key={label + x + y}
          onPress={() => {
            pickAt(x, y);
            setFrame(focusMap(x, y, rank ? 7.8125 : 31.25));
            setQuery("");
          }}
        >
          <Text style={styles.btnText}>
            {label} · {zoneText(resolveTaluka(x, y) ?? "", lang)}
          </Text>
        </Pressable>
      ))}
      {!!query.trim() && !matches.length && (
        <Text style={styles.sub}>{k.noPlace}</Text>
      )}
      <View
        style={styles.mapWrap}
        onLayout={(e) => setSize(e.nativeEvent.layout.width)}
      >
        <Svg
          width={size}
          height={Math.min(size, 380)}
          viewBox={[frame.left, frame.top, frame.size, frame.size].join(" ")}
        >
          {nandedTalukas.map((tk) => (
            <Path
              key={tk.zone}
              d={tk.path}
              fill={value.zone === tk.zone ? "#f8efcf" : "#f6f3e9"}
              stroke={value.zone === tk.zone ? teal : "#8aa5a0"}
              strokeWidth={
                ((value.zone === tk.zone ? 5 : 2) * frame.size) / 1000
              }
            />
          ))}
          <StreetLayer frame={frame} lang={lang} towns px={side} />
          {clusters.map((p) => {
            const [x, y] = projectLatLon(p.lat, p.lon);
            return (
              <G
                key={p.category + p.lat + p.lon}
                transform={`translate(${x} ${y}) scale(${frame.size / 1000}) translate(${-x} ${-y})`}
              >
                <Circle
                  cx={x}
                  cy={y}
                  r={34}
                  fill="#f5dccb"
                  stroke="#a95423"
                  strokeWidth={4}
                />
                <SvgText
                  x={x}
                  y={y + 12}
                  fontSize={36}
                  textAnchor="middle"
                  fill="#52230b"
                >
                  {p.count}
                </SvgText>
              </G>
            );
          })}
          {own && accuracy && value.precision === "gps" ? (
            <Circle
              cx={own[0]}
              cy={own[1]}
              r={accuracy / 194}
              stroke="#005951"
              strokeWidth={frame.size / 360}
              fill="#00887833"
            />
          ) : null}
          {own && (
            <Path
              d={pinPath}
              fill="#bb3925"
              stroke="white"
              strokeWidth={5}
              transform={`translate(${own[0]} ${own[1]}) scale(${frame.size / 650})`}
            />
          )}
        </Svg>
        <View
          style={StyleSheet.absoluteFill}
          accessibilityLabel={k.pinTitle}
          onStartShouldSetResponder={() => true}
          onResponderGrant={touch}
          onResponderMove={touch}
        />
      </View>
      <Chip label={k.openMap} onPress={() => expand(true)} />
      {expanded && (
        <Modal
          visible
          transparent
          animationType="none"
          onRequestClose={() => expand(false)}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              backgroundColor: "white",
              padding: 12,
            }}
          >
            {large}
            <Chip
              label={k.usePin + " · " + zoneText(value.zone, lang)}
              onPress={() => expand(false)}
            />
          </View>
        </Modal>
      )}
      <Text style={styles.sub}>{attribution}</Text>
      {!!inspected && <Text style={styles.sub}>{inspected}</Text>}
      <View style={styles.row}>
        {pinControls(frame, lang, own).map(({ icon, label, next }) => (
          <Pressable
            key={icon}
            style={styles.btn}
            accessibilityLabel={label}
            accessibilityRole="button"
            onPress={() => setFrame(next)}
          >
            <Text style={styles.btnText}>{icon}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Pressable style={styles.btn} onPress={() => void gps()}>
          <Text style={styles.btnText}>{k.useGps}</Text>
        </Pressable>
        {hasPin && (
          <Pressable
            style={styles.btn}
            onPress={() =>
              onPick({ lat: null, lon: null, precision: "taluka" })
            }
          >
            <Text style={styles.btnText}>{k.clearPin}</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.sub}>
        {hasPin
          ? `${k.pinSelected} · ${zoneText(value.zone, lang)} · ${value.lat!.toFixed(4)}° N ${value.lon!.toFixed(4)}° E`
          : `${k.noPin} · ${zoneText(value.zone, lang) || "—"}`}
      </Text>
      {!!error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      {!inline && (
        <Text style={styles.sub}>
          {k.publicClusters}:{" "}
          {clusters.length
            ? clusters.map((p) => `${p.label} (${p.count})`).join(" · ")
            : "—"}
        </Text>
      )}
      <TextInput
        style={styles.input}
        value={value.locality}
        onChangeText={onLocality}
        placeholder={k.localityPlaceholder}
        accessibilityLabel={k.locality}
      />
    </View>
  );
}

export function NewsPanel({
  c,
  lang,
  zone,
  category,
}: {
  c: Client;
  lang: Locale;
  zone?: string;
  category?: string;
}) {
  const k = intakeLabelSet(lang);
  const t = labels[lang],
    feed = useNews(c, zone, lang, category);
  const [full, expand] = useState(false);
  if (!zone) return null;
  const filters: Record<string, string> = {
    all: t[54],
    advisory: k.officerVerified,
    local_news: k.localNews,
    ...(category ? { category: categoryText(category, lang) } : {}),
  };
  const vote = async (id: string, active: boolean) => {
    await c.voteAdvisory(zone, id, active ? "STILL_ACTIVE" : "FIXED_CONFIRMED");
    feed.refresh();
  };
  return (
    <View style={styles.section}>
      <Chip
        label={k.relatedNews + " · " + k.viewAll}
        onPress={() => expand(true)}
      />
      {feed.failed ? (
        <Chip label={k.newsError + " · " + k.retry} onPress={feed.refresh} />
      ) : (
        <Text numberOfLines={2}>
          {feed.loading ? k.loadingNews : feed.items[0]?.title || k.noNews}
        </Text>
      )}
      {full && (
        <Modal
          transparent
          animationType="none"
          onRequestClose={() => expand(false)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "#102b3566",
              justifyContent: "flex-end",
            }}
          >
            <ScrollView
              style={{
                maxHeight: "88%",
                backgroundColor: "white",
                borderRadius: 16,
              }}
              contentContainerStyle={{
                padding: 16,
                gap: 12,
                paddingBottom: 48,
              }}
            >
              <Chip
                label={zoneText(zone, lang) + " × " + k.dismiss}
                onPress={() => expand(false)}
              />
              <ScrollView horizontal>
                {Object.entries(filters).map(([id, label]) => (
                  <Chip
                    key={id}
                    active={feed.filter === id}
                    label={label}
                    onPress={() => feed.choose(id)}
                  />
                ))}
                <Chip label={k.refresh} onPress={feed.refresh} />
              </ScrollView>
              {feed.loading ? (
                <Text style={styles.card}>{k.loadingNews}</Text>
              ) : feed.failed ? (
                <Chip
                  label={k.newsError + " · " + k.retry}
                  onPress={feed.refresh}
                />
              ) : !feed.items.length && !feed.more ? (
                <Text>{k.noNews}</Text>
              ) : null}
              {feed.items.map((item) => {
                const link = safeArticle(item.source_url),
                  verified = item.source_kind === "advisory";
                const meta = [
                  verified ? "✓ " + k.officerVerified : k.localNews,
                  verified
                    ? advisoryState(lang, item.status)
                    : item.source_name,
                  item.estimated_completion_at &&
                    new Date(item.estimated_completion_at).toLocaleString(lang),
                  item.synthetic && k.syntheticDemo,
                  item.published_at &&
                    new Date(item.published_at).toLocaleDateString(lang),
                ]
                  .filter(Boolean)
                  .join(" · ");
                const counts = [
                  t[40] + " · " + (item.confirm_active_count ?? 0),
                  t[41] + " · " + (item.confirm_fixed_count ?? 0),
                ];
                return (
                  <View
                    key={item.source_kind + item.id}
                    style={[
                      styles.card,
                      verified && {
                        borderLeftWidth: 4,
                        borderLeftColor: "#006258",
                      },
                    ]}
                  >
                    <Text style={styles.badge}>{meta}</Text>
                    <Text style={styles.cardTitle}>{item.title}</Text>
                    <Text>{item.summary}</Text>
                    {link && (
                      <Chip
                        label={link.hostname + " ↗"}
                        onPress={() =>
                          void Linking.openURL(link.href).catch(() => {})
                        }
                      />
                    )}
                    {verified &&
                      counts.map((label, i) =>
                        c.auth?.role === "citizen" ? (
                          <Chip
                            key={i}
                            label={label}
                            onPress={() => vote(item.id, !i)}
                          />
                        ) : (
                          <Text key={i}>{label}</Text>
                        ),
                      )}
                  </View>
                );
              })}
              {feed.more && !feed.loading && !feed.failed && (
                <Chip label={k.viewAll + " +"} onPress={feed.next} />
              )}
            </ScrollView>
          </View>
        </Modal>
      )}
    </View>
  );
}
export function VisionPanel({
  c,
  lang,
  chat,
  onAccept,
}: {
  c: Client;
  lang: Locale;
  chat: string;
  onAccept: (suggestion: VisionSuggestion) => void;
}) {
  const k = intakeLabelSet(lang);
  const vision = c.vision && c.vision.chat === chat ? c.vision : null;
  if (!vision) return null;
  const s = vision.suggestion;
  return (
    <View style={[styles.section, styles.vision]}>
      <Text style={styles.heading}>
        {k.photoSuggest} · {vision.provider}
        {vision.model ? " · " + vision.model : ""}
      </Text>
      {c.thumbnail && (
        <Image
          source={{ uri: c.thumbnail }}
          accessibilityLabel={k.photoSuggest}
          style={{ width: 84, height: 84, borderRadius: 12 }}
        />
      )}
      {s.risky && <Text style={styles.error}>{k.protectedRoute}</Text>}
      {!!s.summary && (
        <Text style={styles.body}>
          <Text style={{ fontWeight: "700" }}>{k.description}: </Text>
          {s.summary}
        </Text>
      )}
      {!!s.extracted_text && (
        <Text style={styles.sub}>
          {k.extractedText}: {s.extracted_text}
        </Text>
      )}
      <Text style={styles.sub}>
        {[
          s.suggested_category
            ? `${k.category}: ${categoryText(s.suggested_category, lang)}`
            : "",
          s.urgency_hint !== "unknown"
            ? `${k.urgency}: ${urgencyText(s.urgency_hint, lang)}`
            : "",
          `${k.confidence}: ${Math.round(s.confidence * 100)}%`,
          s.hazard_flags.length
            ? `${k.hazards}: ${s.hazard_flags.join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      <View style={styles.row}>
        <Pressable
          style={[styles.btn, styles.btnPrimary]}
          onPress={() => onAccept(s)}
        >
          <Text style={styles.btnPrimaryText}>{k.accept}</Text>
        </Pressable>
        <Pressable style={styles.btn} onPress={() => c.setVision(null)}>
          <Text style={styles.btnText}>{k.dismiss}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function AppendCard({
  c,
  lang,
  draft,
  onMergeDraft,
}: {
  c: Client;
  lang: Locale;
  draft: Draft;
  onMergeDraft: (description: string) => void;
}) {
  const k = intakeLabelSet(lang);
  const h = c.current;
  const enabled = !!h && !c.isLocal && !c.ticket && !!h.version;
  const candidates = useCandidates(c, enabled);
  const [dismissed, setDismissed] = useState("");
  const [choice, setChoice] = useState<MatchCandidate | null>(null);
  const [observation, setObservation] = useState("");
  const key = h ? h.chat + ":" + h.version : "";
  useEffect(() => {
    setChoice(null);
    setObservation("");
  }, [h?.chat]);
  if (!h || c.isLocal || c.ticket) return null;
  const visible = candidates.filter((m) => key !== dismissed);
  if (!visible.length) return null;
  const selected =
    choice && visible.find((m) => m.id === choice.id && m.kind === choice.kind);
  const clean = observation.trim();
  const kindLabel = (m: MatchCandidate) =>
    m.kind === "own_case"
      ? k.yourCase
      : m.kind === "case"
        ? k.nearbyCase
        : m.kind === "advisory"
          ? k.advisory
          : k.article;
  async function submit(m: MatchCandidate) {
    if (clean.length < 2) return;
    let saved = false;
    if (m.kind === "own_case" && m.ref) saved = await c.appendOwn(m.ref, clean);
    else if (m.kind === "case" || m.kind === "advisory")
      saved = await c.appendPublic(m, clean);
    if (saved) {
      setObservation("");
      setChoice(null);
    }
  }
  return (
    <View style={[styles.section, styles.append]}>
      <Text style={styles.heading}>{k.similarFound}</Text>
      <Text style={styles.sub}>{k.similarHint}</Text>
      {visible.map((m) => (
        <Pressable
          key={m.kind + m.id}
          style={[
            styles.card,
            selected?.id === m.id && selected?.kind === m.kind
              ? styles.cardSelected
              : null,
          ]}
          onPress={() => {
            setChoice(m);
            setObservation(
              m.kind === "article"
                ? m.summary.slice(0, 1000)
                : (draft.description ?? "").slice(0, 1000),
            );
          }}
          accessibilityRole="button"
          accessibilityState={{
            selected: selected?.id === m.id && selected?.kind === m.kind,
          }}
        >
          <Text style={styles.badge}>
            {kindLabel(m)} · {Math.round(m.similarity * 100)}% · {m.zone}
          </Text>
          <Text style={styles.cardTitle}>{m.summary}</Text>
          <Text style={styles.sub}>{m.reason}</Text>
        </Pressable>
      ))}
      {selected && (
        <View style={styles.card}>
          <TextInput
            style={styles.input}
            multiline
            maxLength={1000}
            value={observation}
            onChangeText={setObservation}
            placeholder={k.appendPlaceholder}
            accessibilityLabel={k.appendPlaceholder}
          />
          <Text>{observation.length}/1000</Text>
          {clean.length >= 2 && (
            <View style={styles.preview}>
              <Text style={styles.badge}>
                {k.appendPreview} · {kindLabel(selected)}
              </Text>
              <Text style={styles.body}>{selected.summary}</Text>
              <Text style={styles.body}>+ {clean}</Text>
            </View>
          )}
          <View style={styles.row}>
            {selected.kind === "own_case" && selected.ref && (
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                disabled={clean.length < 2 || c.busy}
                onPress={() => void submit(selected)}
              >
                <Text style={styles.btnPrimaryText}>{k.appendToOwn}</Text>
              </Pressable>
            )}
            {(selected.kind === "case" || selected.kind === "advisory") && (
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                disabled={clean.length < 2 || c.busy}
                onPress={() => void submit(selected)}
              >
                <Text style={styles.btnPrimaryText}>{k.appendToReport}</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.btn}
              disabled={
                clean.length < 2 ||
                clean === draft.description?.trim() ||
                (draft.description?.length ?? 0) + 1 + clean.length > 2000
              }
              onPress={() => {
                onMergeDraft(
                  (draft.description ? draft.description + "\n" : "") + clean,
                );
                setObservation("");
              }}
            >
              <Text style={styles.btnText}>{k.addToDraft}</Text>
            </Pressable>
          </View>
        </View>
      )}
      <Pressable
        style={styles.btn}
        onPress={() => {
          setDismissed(key);
          setChoice(null);
        }}
      >
        <Text style={styles.btnText}>{k.keepSeparate}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: "#dce8e5",
  },
  heading: { fontSize: 18, fontWeight: "700", color: "#163738" },
  sub: { fontSize: 13, lineHeight: 19, color: "#3c5559" },
  body: { fontSize: 15, lineHeight: 21, color: "#163738" },
  link: { fontSize: 12, color: teal, textDecorationLine: "underline" },
  error: { fontSize: 13, color: "#9b2c2c", fontWeight: "600" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  btn: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#b9d3cd",
    backgroundColor: "white",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: teal, borderColor: teal },
  btnText: { color: "#123d3a", fontSize: 14, fontWeight: "600" },
  btnPrimaryText: { color: "white", fontSize: 14, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderColor: "#b9d3cd",
    borderRadius: 12,
    padding: 10,
    fontSize: 15,
    color: "#122f32",
    backgroundColor: "white",
    minHeight: 44,
  },
  mapWrap: {
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#b9d3cd",
    backgroundColor: "#f1f6f4",
  },
  card: {
    gap: 4,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dce8e5",
    backgroundColor: "#f8faf7",
  },
  cardSelected: { borderColor: teal, backgroundColor: "#eaf5f2" },
  badge: { fontSize: 12, fontWeight: "700", color: teal },
  cardTitle: { fontSize: 15, fontWeight: "600", color: "#163738" },
  preview: {
    gap: 3,
    padding: 8,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: teal,
    backgroundColor: "#eef6f4",
  },
  vision: { backgroundColor: "#eef6f4", padding: 12, borderRadius: 14 },
  append: { backgroundColor: "#fbf6ec", padding: 12, borderRadius: 14 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: "#e5f1ee",
    borderWidth: 1,
    borderColor: "#b9d3cd",
    minHeight: 40,
  },
  pillBar: {
    width: 54,
    height: 7,
    borderRadius: 99,
    backgroundColor: "#cfe2dd",
    overflow: "hidden",
  },
  pillFill: { height: "100%", backgroundColor: teal, borderRadius: 99 },
  pillText: { fontSize: 13, fontWeight: "700", color: "#123d3a" },
  pillNext: { flex: 1, textAlign: "right", fontSize: 12, color: "#3c5559" },
});

export function ChatLocation({ c, lang }: { c: Client; lang: Locale }) {
  const k = intakeLabelSet(lang);
  const [pin, setPin] = useState<PinValue>({
    zone: "",
    lat: null,
    lon: null,
    precision: null,
    locality: "",
  });
  const disabled =
    c.busy || pin.lat == null || pin.lon == null || (!c.online && !c.isLocal);
  return (
    <View style={styles.section}>
      <PinPicker
        c={c}
        lang={lang}
        value={pin}
        onPick={(v) => setPin((prev) => ({ ...prev, ...v }))}
        onLocality={(locality) => setPin((prev) => ({ ...prev, locality }))}
        inline
      />
      <Pressable
        accessibilityRole="button"
        style={[
          styles.btn,
          styles.btnPrimary,
          { opacity: disabled ? 0.55 : 1 },
        ]}
        disabled={disabled}
        onPress={() => {
          if (pin.lat != null && pin.lon != null)
            void c.answerLocation({
              lat: pin.lat,
              lon: pin.lon,
              zone: pin.zone,
              location_precision: pin.precision === "gps" ? "gps" : "pin",
              locality: pin.locality,
            });
        }}
      >
        <Text style={styles.btnPrimaryText}>
          {k.usePin}
          {pin.lat != null ? " · " + zoneText(pin.zone, lang) : ""}
        </Text>
      </Pressable>
    </View>
  );
}
