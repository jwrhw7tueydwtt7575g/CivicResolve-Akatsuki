import { useState } from "react";
import type { Client, Ticket, RegionDetail } from "@civic/contracts";
import {
  chartText,
  distribution,
  queueView,
  talukaName,
  type Group,
  type Locale,
} from "@civic/design";
import "./charts.css";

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
  if (!total) return <p className="muted">{t("empty")}</p>;
  return (
    <div className="reportMix">
      <div className="reportRing">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {slices.map((s) => (
            <path
              key={s.category}
              d={s.path}
              fill="none"
              stroke={s.color}
              strokeWidth={selected === s ? 22 : 18}
              opacity={selected && selected !== s ? 0.35 : 1}
              onClick={() => toggle(s.category)}
            >
              <title>
                {s.label} · {s.count} ({s.percent}%)
              </title>
            </path>
          ))}
        </svg>
        <button
          type="button"
          aria-label={t("reset")}
          disabled={!selected}
          onClick={() => select("")}
        >
          <strong>{selected?.count ?? total}</strong>
          <span>
            {selected
              ? selected.percent + "%"
              : t(sample ? "sampleTotal" : "total")}
          </span>
        </button>
      </div>
      <div className="reportLegend">
        {slices.map((s) => (
          <button
            key={s.category}
            type="button"
            aria-pressed={s === selected}
            onClick={() => toggle(s.category)}
          >
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{s.count}</b>
            <small>{s.percent}%</small>
          </button>
        ))}
      </div>
    </div>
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
    <section className="reportChart">
      <h4>{t("title")}</h4>
      <small className="muted">{t("live")}</small>
      <Ring key={detail.zone} groups={groups} lang={lang} />
    </section>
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
    <section className="reportChart queueChart">
      <div className="row wrap">
        <h3>{t("queue")}</h3>
        <small className="muted">{t("scope")}</small>
      </div>
      {empty && (
        <>
          <div className="row wrap">
            <small>{t("empty")}</small>
            <button
              type="button"
              aria-expanded={preview}
              onClick={() => setPreview(!preview)}
            >
              {t(preview ? "hide" : "preview")}
            </button>
          </div>
          {preview && (
            <>
              <small className="sampleChartLabel">
                {t("sample")} · {talukaName(zone, lang)}
              </small>
            </>
          )}
        </>
      )}
      {(!empty || sample) && (
        <div className="queueVisuals">
          <div>
            <h4>{t("title")}</h4>
            <Ring
              key={String(sample)}
              groups={groups}
              lang={lang}
              sample={sample}
            />
          </div>
          {bars.length > 0 && (
            <div className="stageBars">
              <h4>{t("stages")}</h4>
              {bars.map((b) => (
                <div key={b.id}>
                  <div>
                    <span>{b.label}</span>
                    <b>{b.count}</b>
                  </div>
                  <div className="stageTrack">
                    <i
                      style={{
                        background: b.color,
                        width: (100 * b.count) / max + "%",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
