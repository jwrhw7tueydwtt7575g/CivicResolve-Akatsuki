import { useState } from "react";
import { Pressable, View, Text, StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";
import {
  chartText,
  distribution,
  queueView,
  talukaName,
  type Group,
  type Locale,
} from "@civic/design";
import type { RegionDetail, Client, Ticket } from "@civic/contracts";

function Ring({
  groups,
  lang,
  sample = false,
}: {
  groups: Group[];
  lang: Locale;
  sample?: boolean;
}) {
  const t = chartText(lang);
  const { slices, total } = distribution(groups, lang);
  const [focus, select] = useState("");
  const selected = slices.find((s) => s.category === focus);
  const toggle = (code: string) => select(code === focus ? "" : code);
  if (!total) return <Text style={s.note}>{t("empty")}</Text>;
  return (
    <View>
      <View style={s.ring}>
        <Svg width={158} height={158} viewBox="0 0 120 120">
          {slices.map((row) => (
            <Path
              key={row.category}
              d={row.path}
              fill="none"
              stroke={row.color}
              strokeWidth={selected === row ? 22 : 18}
              opacity={selected && selected !== row ? 0.35 : 1}
              onPress={() => toggle(row.category)}
            />
          ))}
        </Svg>
        <Pressable
          accessibilityRole="button"
          disabled={!selected}
          accessibilityLabel={t("reset") + " " + total}
          onPress={() => select("")}
          style={s.center}
        >
          <Text style={s.total}>{selected?.count ?? total}</Text>
          <Text style={s.note}>
            {selected
              ? selected.percent + "%"
              : t(sample ? "sampleTotal" : "total")}
          </Text>
        </Pressable>
      </View>
      {slices.map((row) => (
        <Pressable
          key={row.category}
          accessibilityRole="button"
          accessibilityState={{ selected: selected === row }}
          onPress={() => toggle(row.category)}
          style={[s.row, selected === row && s.selected]}
        >
          <View style={[s.dot, { backgroundColor: row.color }]} />
          <Text style={s.label}>{row.label}</Text>
          <Text style={s.count}>{row.count}</Text>
          <Text style={s.percent}>{row.percent}%</Text>
        </Pressable>
      ))}
    </View>
  );
}
export function AreaChart({
  detail,
  lang,
}: {
  detail: RegionDetail;
  lang: Locale;
}) {
  const t = chartText(lang);
  const groups = detail.clusters;
  if (!groups.length) return null;
  return (
    <View style={s.card}>
      <Text style={s.title}>{t("title")}</Text>
      <Text style={s.note}>{t("live")}</Text>
      <Ring key={detail.zone} groups={groups} lang={lang} />
    </View>
  );
}
export function QueueCharts({
  rows,
  c,
  lang,
}: {
  rows: Ticket[];
  c: Client;
  lang: Locale;
}) {
  const t = chartText(lang);
  const [preview, setPreview] = useState(false);
  const { groups, bars, empty, zone, sample } = queueView(
    rows,
    new Map(c.catalog?.items.map((i) => [i.code, i.label])),
    lang,
    c.auth?.zone,
    preview,
  );
  const max = Math.max(...bars.map((b) => b.count), 1);

  return (
    <View style={s.card}>
      <Text style={s.title}>{t("queue")}</Text>
      <Text style={s.note}>{t("scope")}</Text>
      {empty && (
        <>
          <Text style={s.note}>{t("empty")}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: preview }}
            style={s.row}
            onPress={() => setPreview(!preview)}
          >
            <Text style={s.count}>{t(preview ? "hide" : "preview")}</Text>
          </Pressable>
          {preview && (
            <>
              <Text style={s.note}>
                {t("sample")} · {talukaName(zone, lang)}
              </Text>
            </>
          )}
        </>
      )}
      {(!empty || sample) && (
        <>
          <Text style={s.title}>{t("title")}</Text>
          <Ring
            key={String(sample)}
            groups={groups}
            lang={lang}
            sample={sample}
          />
          {!!bars.length && <Text style={s.title}>{t("stages")}</Text>}
          {bars.map((b) => (
            <View key={b.id}>
              <View style={s.row}>
                <Text style={s.label}>{b.label}</Text>
                <Text style={s.count}>{b.count}</Text>
              </View>
              <View style={s.track}>
                <View
                  style={[
                    s.track,
                    {
                      backgroundColor: b.color,
                      width: `${(100 * b.count) / max}%`,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    borderColor: "#d4e3e1",
    borderWidth: 1,
    backgroundColor: "#fff",
    padding: 14,
    gap: 7,
    borderRadius: 16,
    marginVertical: 10,
  },
  title: { fontSize: 16, fontWeight: "700", color: "#182e32" },
  note: { color: "#496365", fontSize: 13 },
  ring: { alignSelf: "center", width: 158, height: 158 },
  center: {
    position: "absolute",
    top: 36,
    left: 36,
    width: 86,
    height: 86,
    alignItems: "center",
    justifyContent: "center",
  },
  total: { fontSize: 26, fontWeight: "700", color: "#182e32" },
  label: { color: "#182e32", fontSize: 14, flex: 1 },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    padding: 6,
    minHeight: 44,
    borderRadius: 9,
  },
  selected: { backgroundColor: "#dff2ee" },
  dot: { width: 11, height: 11, borderRadius: 6 },
  count: { color: "#00675d", fontWeight: "700" },
  percent: { color: "#496365", width: 42, textAlign: "right" },
  track: { backgroundColor: "#edf3f1", height: 7, borderRadius: 5 },
});
