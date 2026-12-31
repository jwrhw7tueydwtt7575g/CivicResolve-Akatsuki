import {
  chartText,
  distribution,
  exampleGroups,
} from "../../packages/design/charts.ts";
import { nandedTalukas, talukaName } from "../../packages/design/nandedMap.ts";

// Render only the shared public examples. This page has no access to case data.
export function areaPreview(lang) {
  const t = chartText(lang);
  const zones = nandedTalukas.map((t) => t.zone).sort();
  const initial = "Hadgaon";
  const area = { en: "Choose a taluka", mr: "तालुका निवडा", hi: "तालुका चुनें" }[
    lang
  ];
  const [heading, story, source, link] = {
    en: [
      "Area updates",
      "Water network maintenance",
      "Local bulletin",
      "Open area map",
    ],
    mr: [
      "परिसरातील बातम्या",
      "पाणीपुरवठा यंत्रणेची देखभाल",
      "स्थानिक वार्तापत्र",
      "परिसर नकाशा उघडा",
    ],
    hi: [
      "क्षेत्र की खबरें",
      "जलापूर्ति तंत्र का रखरखाव",
      "स्थानीय समाचार",
      "क्षेत्र का नक्शा खोलें",
    ],
  }[lang];
  const panels = zones
    .map((zone) => {
      const { slices, total } = distribution(exampleGroups(zone), lang);
      return `<div class="area-demo" data-zone="${zone}" ${zone === initial ? "" : "hidden"}>
 <svg viewBox="0 0 120 120" aria-hidden="true">
 ${slices.map((s) => `<path d="${s.path}" fill="none" stroke="${s.color}" stroke-width="18"/>`).join("")}
 <text text-anchor="middle" x="60" y="60" font-size="19" font-weight="700" fill="currentColor">${total}</text>
 <text text-anchor="middle" x="60" y="73" font-size="8" fill="currentColor">${t("sampleTotal")}</text></svg>
 <div>${slices.map((s) => `<div class="demo-stat"><svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="${s.color}"/></svg><span>${s.label}</span><b>${s.count}</b><small>${s.percent}%</small></div>`).join("")}</div>
 <article class="sample-update"><small>${heading} · ${t("sample")}</small><h3>${talukaName(zone, lang)} · ${story}</h3><span>${source}</span> <a href="/app/">${link} ↗</a></article>
 </div>`;
    })
    .join("");
  return `<section class="wrap area-preview" aria-labelledby="area-heading">
 <div><div class="kicker">${t("sample")}</div><h2 id="area-heading">${t("title")}</h2>
 <label>${area}<select id="preview-zone">${zones.map((z) => `<option value="${z}" ${z === initial ? "selected" : ""}>${talukaName(z, lang)}</option>`).join("")}</select></label></div>
 <div aria-live="polite">${panels}</div></section>`;
}
