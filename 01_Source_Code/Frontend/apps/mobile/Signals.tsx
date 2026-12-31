import { Text, View } from "react-native";
import {
  impactText,
  scanText,
  signalLabels,
  type ImpactScore,
  type PhotoCheck,
  type Locale,
} from "@civic/contracts";

export function MobileImpact({
  value,
  lang,
}: {
  value?: ImpactScore;
  lang: Locale;
}) {
  if (!value) return null;
  const display = impactText(value, lang),
    k = signalLabels(lang);
  return (
    <View
      style={{
        gap: 6,
        padding: 12,
        borderRadius: 12,
        backgroundColor: "#e7f4f1",
      }}
    >
      <Text style={{ fontWeight: "700", color: "#124e46" }}>
        {k.impact} · {value.score}/100 · {display.tier} · {display.source}
      </Text>
      {display.metrics.map((m) => (
        <View key={m.key}>
          <Text>
            {m.label} · {m.score}
          </Text>
          <View
            style={{ height: 5, borderRadius: 3, backgroundColor: "#c4ddd7" }}
          >
            <View
              style={{
                width: `${m.score}%`,
                height: 5,
                borderRadius: 3,
                backgroundColor: "#00675d",
              }}
            />
          </View>
        </View>
      ))}
      <Text>{display.rationale}</Text>
      <Text>{k.impactNote}</Text>
    </View>
  );
}
export function MobileScan({
  value,
  lang,
}: {
  value?: PhotoCheck;
  lang: Locale;
}) {
  if (!value) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={{
        padding: 10,
        borderRadius: 10,
        backgroundColor: value.ai_generated ? "#ffedd5" : "#e7f4f1",
        color: "#203836",
      }}
    >
      {scanText(value, lang).join("\n")}
    </Text>
  );
}
