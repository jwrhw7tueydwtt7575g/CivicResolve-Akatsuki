import { MobileScan } from "./Signals";
import { useEffect, useState, type ReactNode } from "react";
import { View, Text, TextInput, ScrollView, Image } from "react-native";
import {
  type Client,
  type Ticket,
  type StaffPhoto,
  type PhotoCheck,
  useQueue,
  signalLabels,
  useProof,
} from "@civic/contracts";
import {
  type Locale,
  journey as j,
  intakeLabelSet,
  urgencyText,
  statusLabel,
  categoryText,
  departmentText,
} from "@civic/design";
import { caseMarkers, coordinates, tagLabel } from "@civic/design/useMap";
import type { GeoTag } from "@civic/design/mapTiles";
import { File } from "expo-file-system";
import * as Photos from "expo-image-picker";
import { CivicMap, Chip } from "./CivicMap";
import { QueueCharts } from "./Charts";
type Props = { c: Client; lang: Locale };
export function OfficerMap({
  c,
  lang,
  tools,
  header,
  scope,
  children,
}: Props & {
  tools: ReactNode;
  header?: ReactNode;
  scope?: { department?: string; zone?: string };
  children: (ticket: Ticket, close: () => void) => ReactNode;
}) {
  const q = useQueue(c, scope),
    k = intakeLabelSet(lang);
  const [byImpact, sortImpact] = useState(false);
  const [list, toggle] = useState(false),
    [only, setOnly] = useState(false),
    [id, select] = useState(""),
    [expanded, open] = useState(false),
    [charts, show] = useState(false);
  useEffect(() => {
    select("");
    open(false);
    setOnly(false);
    if (scope) toggle(!!scope.department);
  }, [scope?.department, scope?.zone]);
  const r = q.rows.find((r) => r.ref === id),
    pins = caseMarkers(q.rows, lang),
    unpinnedCount = q.rows.filter((row) => !coordinates(row)).length;
  const labels = signalLabels(lang);
  const rows = byImpact
    ? [...q.rows].sort(
        (a, b) => (b.impact?.score ?? -1) - (a.impact?.score ?? -1),
      )
    : q.rows;
  const label = (r: Ticket) =>
    [
      r.ref,
      ...(r.impact
        ? [
            labels.impact +
              " " +
              r.impact.score +
              " · " +
              labels.tier[r.impact.tier],
          ]
        : []),
      ...(r.route_hint
        ? [
            j(lang, "checkRoute") +
              " · " +
              departmentText(r.route_hint.department, lang),
          ]
        : []),
      categoryText(r.category, lang),
      urgencyText(r.urgency ?? "unknown", lang),
      statusLabel(r.state, lang),
      r.location?.locality || r.zone,
      ...(c.auth?.role === "admin" && r.department
        ? [departmentText(r.department, lang)]
        : []),
    ].join(" · ");
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 12, gap: 8 }}
    >
      {header}
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Chip label={k.map} active={!list} onPress={() => toggle(false)} />
        <Chip
          label={k.list + " · " + q.rows.length}
          active={list}
          onPress={() => {
            setOnly(false);
            toggle(true);
          }}
        />
        {list && (
          <Chip
            label={labels.sort}
            active={byImpact}
            onPress={() => sortImpact(!byImpact)}
          />
        )}
        <Chip label={k.insights} onPress={() => show(!charts)} />
      </View>
      <TextInput
        style={{
          padding: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: "#8aa6a3",
        }}
        value={q.search}
        onChangeText={q.setSearch}
        placeholder={j(lang, "query")}
      />
      <ScrollView horizontal>
        {q.tabs.map((t) => (
          <Chip
            key={t.key}
            label={j(lang, t.key) + " · " + t.count}
            active={t.key === q.filter}
            onPress={() => q.setFilter(t.key)}
          />
        ))}
        {["low", "normal", "high"].map((v) => (
          <Chip
            key={v}
            label={urgencyText(v, lang)}
            active={v === q.urgency}
            onPress={() => q.setUrgency(q.urgency === v ? "" : v)}
          />
        ))}
      </ScrollView>
      {charts && (
        <>
          <QueueCharts c={c} lang={lang} rows={q.rows} />
          {tools}
        </>
      )}
      {list ? (
        rows
          .filter((r) => !only || !coordinates(r))
          .map((row) => (
            <Chip
              key={row.ref}
              label={label(row)}
              onPress={() => {
                select(row.ref);
                toggle(false);
                open(true);
              }}
            />
          ))
      ) : (
        <>
          <CivicMap
            online={c.online}
            lang={lang}
            markers={pins}
            selected={r?.ref}
            selectedZone={r?.zone}
            onOpen={(ref) => {
              open(false);
              select(ref);
            }}
          />
          {r && (
            <Chip active label={label(r) + " ›"} onPress={() => open(true)} />
          )}
          <Chip
            label={k.unpinned + " · " + unpinnedCount}
            onPress={() => {
              setOnly(true);
              toggle(true);
            }}
          />
        </>
      )}
      {!q.rows.length && <Text>{j(lang, "none")}</Text>}
      {expanded && r && children(r, () => open(false))}
    </ScrollView>
  );
}
export function CompletionCard({ c, r, lang }: Props & { r: Ticket }) {
  const k = intakeLabelSet(lang),
    spot = coordinates(r);
  const [scan, saveScan] = useState<PhotoCheck>();
  const [photo, setPhoto] = useState<File>(),
    [tag, set] = useState<GeoTag>(),
    [confirmed, check] = useState(false);
  function pick(camera: boolean) {
    void c.run(async () => {
      if (camera && !(await Photos.requestCameraPermissionsAsync()).granted)
        throw Error(k.photoFailed);
      const result = await (
        camera ? Photos.launchCameraAsync : Photos.launchImageLibraryAsync
      )({ mediaTypes: ["images"], quality: 0.85 });
      if (result.canceled || !result.assets?.length) return;
      const file = new File(result.assets[0].uri);
      if (
        !file.size ||
        file.size > 5000000 ||
        !["image/jpeg", "image/png"].includes(file.type)
      )
        throw Error("JPEG / PNG · 5 MB");
      const checkResult = await c.request<PhotoCheck>("media/scan", {
        photo: await file.base64(),
      });
      saveScan(checkResult);
      setPhoto(checkResult.blocked ? undefined : file);
      set(undefined);
      check(false);
    });
  }
  return (
    <View style={{ gap: 8 }}>
      <Chip label={j(lang, "after")} onPress={() => pick(false)} />
      <Chip label={"📷 " + j(lang, "after")} onPress={() => pick(true)} />
      <MobileScan value={scan} lang={lang} />
      {photo && (
        <>
          <Image
            accessibilityLabel={j(lang, "after")}
            source={{ uri: photo.uri }}
            style={{ height: 160 }}
            resizeMode="contain"
          />
          <CivicMap
            key={photo.uri}
            lang={lang}
            online={c.online}
            markers={caseMarkers([r], lang)}
            spot={spot}
            onPick={(p) => {
              set(p);
              check(false);
            }}
          />
          {tag && (
            <>
              <Text>
                {tagLabel(tag, lang, spot, r.completion_max_distance_m)}
              </Text>
              <Chip
                label={k.confirmSpot}
                active={confirmed}
                onPress={() => check(!confirmed)}
              />
            </>
          )}
          {(!tag || confirmed) && !c.busy && (
            <Chip
              label={k.submitPhoto}
              active
              onPress={() => {
                void photo
                  .base64()
                  .then((b64) => c.complete(r, b64, tag))
                  .catch((err) =>
                    c.fail(err instanceof Error ? err.message : k.photoFailed),
                  );
              }}
            />
          )}
        </>
      )}
    </View>
  );
}
export function StaffProof({ c, r, lang }: Props & { r: Ticket }) {
  const { photos } = useProof(c, r);
  const [before, set] = useState<StaffPhoto[]>();
  const k = intakeLabelSet(lang);
  const evidence = (
    <View style={{ gap: 8 }}>
      {before ? (
        before.length ? (
          before.map((p) => (
            <View key={p.id}>
              <Image
                resizeMode="contain"
                accessibilityLabel={j(lang, "before")}
                style={{ height: 160 }}
                source={{ uri: "data:image/jpeg;base64," + p.jpeg }}
              />
              <MobileScan value={p.ai_check} lang={lang} />
              {p.ocr && <Text>{p.ocr}</Text>}
              <Text>
                {p.hazard_flags?.map((f) => f.replaceAll("_", " ")).join(" · ")}
              </Text>
            </View>
          ))
        ) : (
          <Text>{j(lang, "absent")}</Text>
        )
      ) : (
        <Chip
          label={k.evidencePhotos}
          onPress={() =>
            c.run(async () =>
              set(await c.request("officer/" + r.ref + "/evidence")),
            )
          }
        />
      )}
    </View>
  );
  if (!photos) return evidence;

  return (
    <View>
      {(["before", "after"] as const).map(
        (key) =>
          photos[key] && (
            <Image
              key={key}
              resizeMode="contain"
              accessibilityLabel={j(lang, key)}
              style={{ height: 160 }}
              source={{ uri: "data:image/jpeg;base64," + photos[key] }}
            />
          ),
      )}
      {photos.geotag && <Text>{tagLabel(photos.geotag, lang)}</Text>}
      {evidence}
    </View>
  );
}
