import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { type MapProps, useMap, clusterTone } from "@civic/design/useMap";
import { projectPath } from "@civic/design/mapTiles";
import {
  nandedTalukas,
  intakeLabelSet,
  attribution,
  mapCopy,
} from "@civic/design";
import { StreetLayer } from "./StreetLayer";
import { locate } from "./location";
const config = {
  url: process.env.EXPO_PUBLIC_MAP_TILE_URL ?? "",
  attribution: process.env.EXPO_PUBLIC_MAP_TILE_ATTRIBUTION ?? "",
  maxZoom: Number(process.env.EXPO_PUBLIC_MAP_TILE_MAX_ZOOM) || 18,
};
export function Chip({
  label,
  accessibilityLabel,
  onPress,
  active = false,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: "#006258" }]}
    >
      <Text style={{ fontWeight: "600", color: active ? "white" : "#164341" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function CivicMap(props: MapProps) {
  const m = useMap(props, locate, config),
    { view, unit, px } = m;
  const k = intakeLabelSet(props.lang),
    copy = mapCopy[props.lang];
  return (
    <View
      style={{ gap: 4 }}
      onLayout={(e) => {
        if (e.nativeEvent.layout.width) m.resize(e.nativeEvent.layout.width);
      }}
    >
      <ScrollView horizontal>
        <Chip
          label="＋"
          accessibilityLabel={copy[3]}
          onPress={() => m.zoom(0.5)}
        />
        <Chip
          label="−"
          accessibilityLabel={copy[4]}
          onPress={() => m.zoom(2)}
        />
        <Chip label="↺" accessibilityLabel={copy[5]} onPress={m.reset} />
        <Chip label={m.gps.error ? k.retry : k.useGps} onPress={m.locateMe} />
        {m.enabled &&
          [copy[1], copy[0], k.hybrid].map((title, i) => (
            <Chip
              key={title}
              active={i === m.layer}
              label={title}
              onPress={() => m.change(i)}
            />
          ))}
      </ScrollView>
      <View
        style={{
          width: "100%",
          aspectRatio: 1,
          backgroundColor: "#dfeee8",
          overflow: "hidden",
          borderRadius: 12,
        }}
      >
        {m.tiles.map((t) => (
          <Image
            key={t.url}
            style={{
              position: "absolute",
              left: (t.x - view.left) / unit,
              top: (t.y - view.top) / unit,
              width: t.size / unit,
              height: t.size / unit,
            }}
            source={{ uri: t.url }}
            onError={m.fallback}
          />
        ))}
        <Pressable
          accessibilityLabel={k.map}
          onPress={(e) =>
            m.tap(e.nativeEvent.locationX, e.nativeEvent.locationY)
          }
        >
          <Svg
            pointerEvents="none"
            width={px}
            height={px}
            viewBox={[view.left, view.top, view.size, view.size].join(" ")}
          >
            {nandedTalukas.map((t) => (
              <Path
                key={t.zone}
                d={m.satellite ? projectPath(t.path) : t.path}
                fill={m.satellite ? "none" : "#f7f6eb"}
                stroke={m.satellite ? "white" : "#688983"}
                strokeWidth={unit}
              />
            ))}
            {m.layer !== 1 && (
              <StreetLayer
                frame={m.streets}
                towns
                lang={props.lang}
                px={px}
                mercator={m.satellite}
              />
            )}
            {m.mine && (
              <>
                <Circle
                  cx={m.mx}
                  cy={m.my}
                  r={m.radius}
                  fill="#106adc33"
                  stroke="#12509d"
                  strokeWidth={unit}
                />
                <Circle
                  cx={m.mx}
                  cy={m.my}
                  r={8 * unit}
                  fill="#12509d"
                  stroke="white"
                  strokeWidth={2 * unit}
                />
              </>
            )}
          </Svg>
        </Pressable>
        {m.groups.map(({ items, x, y }) => {
          const pin = clusterTone(items);
          const approx = Boolean(items[0].approximate);
          const active = items.some((i) => i.id === props.selected);
          const overlapsExact =
            approx &&
            m.groups.some(
              (g) =>
                !g.items[0].approximate &&
                Math.hypot(g.x - x, g.y - y) / unit < 48,
            );
          return (
            <Pressable
              disabled={!props.onOpen}
              key={pin.id}
              accessibilityRole="button"
              accessibilityLabel={pin.label}
              onPress={() => m.open(items)}
              style={[
                styles.marker,
                approx && styles.approx,
                {
                  pointerEvents: props.onOpen ? "auto" : "none",
                  zIndex: approx ? 1 : 3,
                  left: (x - view.left) / unit - 22 + (overlapsExact ? 48 : 0),
                  top: (y - view.top) / unit - 22,
                  backgroundColor: active ? "#13262d" : pin.color,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? "white" : (pin.ink ?? "white"),
                  fontWeight: "800",
                }}
              >
                {items.length > 1 ? items.length : pin.symbol}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: "#244747" }}>
        {m.gps.error || "↑ N"} · {m.scale} ·{" "}
        {m.satellite && config.attribution ? config.attribution + " · " : ""}
        {attribution}
      </Text>
      {!!m.stack.length && (
        <View style={{ gap: 4 }}>
          <Chip label={k.dismiss} onPress={() => m.show([])} />
          {m.stack.map((p) => (
            <Chip key={p.id} label={p.label} onPress={() => m.open([p])} />
          ))}
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    minWidth: 44,
    padding: 12,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: "#e2f0ed",
    margin: 2,
  },
  marker: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "white",
  },
  approx: {
    borderStyle: "dashed",
    borderColor: "#1b1f23",
  },
});
