import { useState, useEffect } from "react";
import {
  useImpact,
  signalLabels,
  impactText,
  scanText,
  newsLabel,
  words,
  type Locale,
  type Client,
  type ImpactScore,
  type PhotoCheck,
  type NewsItem,
} from "@civic/contracts";
import { categoryText, talukaName } from "@civic/design";
type Language = { lang: Locale };

export function ImpactMeter({
  value,
  lang,
}: Language & { value?: ImpactScore }) {
  if (!value) return null;
  const k = signalLabels(lang),
    display = impactText(value, lang);
  return (
    <section
      className={"impactMeter signalBox " + value.tier}
      aria-label={k.impact}
    >
      <div className="row wrap">
        <strong>
          {k.impact} · {value.score}/100
        </strong>
        <span className="signalChip">{display.tier}</span>
        <small>{display.source}</small>
      </div>
      <progress max={100} value={value.score} aria-label={k.impact} />
      {display.metrics.map((m) => (
        <div key={m.key} className="signalMetric">
          <span>{m.label}</span>
          <progress max={100} value={m.score} aria-label={m.label} />
          <small>{m.score}</small>
        </div>
      ))}
      <small>{display.rationale}</small>
      <small className="muted">{k.impactNote}</small>
    </section>
  );
}
export function DraftImpact({
  c,
  dirty,
  lang,
}: Language & { c: Client; dirty: boolean }) {
  const { enabled, value, finished } = useImpact(c, dirty),
    t = words(lang);
  if (!enabled)
    return dirty ? (
      <small>
        {t(
          "Save changes to refresh the impact estimate.",
          "परिणामाचा अंदाज पाहण्यासाठी बदल जतन करा.",
          "प्रभाव का अनुमान देखने के लिए बदलाव सहेजें।",
        )}
      </small>
    ) : null;
  return value ? (
    <ImpactMeter value={value} lang={lang} />
  ) : (
    <small>
      {finished
        ? t(
            "Impact will be calculated on submission.",
            "अर्ज पाठवल्यावर परिणाम मोजला जाईल.",
            "भेजने पर प्रभाव की गणना होगी।",
          )
        : t("Estimating impact…", "परिणाम मोजत आहे…", "प्रभाव का अनुमान जारी…")}
    </small>
  );
}
export function ScanBadge({ value, lang }: Language & { value?: PhotoCheck }) {
  if (!value) return null;
  const [title, details, note, action] = scanText(value, lang);
  return (
    <div
      role="status"
      className={
        "signalBox scanBadge " + (value.ai_generated ? "critical" : "")
      }
    >
      <strong>{title}</strong>
      <small>{details}</small>
      <small>{note}</small>
      {action && <strong>{action}</strong>}
    </div>
  );
}
export function useScan(c: Client, lang: Locale, photo?: File | string) {
  const k = signalLabels(lang);
  const [result, set] = useState<{
    photo: File | string;
    value?: PhotoCheck;
  }>();
  useEffect(() => {
    if (!photo || !c.online) return;
    let live = true;
    const failed = () => {
      if (live) set({ photo });
    };
    const scan = (data: string) =>
      void c
        .request<PhotoCheck>("media/scan", { photo: data.split(",").at(-1) })
        .then((value) => {
          if (live) set({ photo, value });
        })
        .catch(failed);
    const reader = new FileReader();
    if (typeof photo === "string") scan(photo);
    else if (!photo.size || photo.size > 5000000) failed();
    else {
      reader.onload = () => scan(String(reader.result));
      reader.onerror = failed;
      reader.readAsDataURL(photo);
    }
    return () => {
      live = false;
      reader.abort();
    };
  }, [photo, c.online]);
  const ready = result?.photo === photo && !!result;
  const value = ready ? result.value : undefined;
  return {
    disabled: !value || value.blocked || !c.online,
    warning: value?.warning,
    badge: !photo ? null : value ? (
      <ScanBadge lang={lang} value={value} />
    ) : (
      <small role="status">
        {!c.online ? k.offline : ready ? k.failed : k.scanning}
      </small>
    ),
  };
}

export function NewsCards({
  items,
  lang,
  onOpen,
}: {
  lang: Locale;
  items: NewsItem[];
  onOpen: (zone: string) => void;
}) {
  return (
    <div className="newsCards">
      {items.slice(0, 5).map((n) => (
        <section className="signalBox" key={n.id}>
          <div className="row wrap">
            <span className="signalChip">{newsLabel(n, lang)}</span>
            <small>
              {n.zone
                ? talukaName(n.zone, lang)
                : words(lang)("District", "जिल्हा", "ज़िला")}{" "}
              ·{" "}
              {n.category
                ? categoryText(n.category, lang)
                : words(lang)("General", "सामान्य", "सामान्य")}
            </small>
          </div>
          <strong>{n.title}</strong>
          <span>{n.snippet || n.summary}</span>
          <small>
            {n.source_name} · {n.published_at?.slice(0, 10)}
          </small>
          <button type="button" onClick={() => onOpen(n.zone ?? "")}>
            {words(lang)(
              "Open Regional News",
              "प्रादेशिक बातम्या उघडा",
              "क्षेत्रीय समाचार खोलें",
            )}
          </button>
        </section>
      ))}
    </div>
  );
}
