import type { Locale } from "./index";
import { categoryText } from "./categories";
import { talukaName } from "./nandedMap";

export type QuickChip = {
  field: "category" | "zone" | "urgency" | "affected";
  label: string;
  text: string;
  value: string;
};
type Item = { code: string; label: string; zone: string };

export function zoneText(zone: string, lang: Locale) {
  const name = talukaName(zone, lang);
  return name && name !== zone ? name : zone;
}

export function quickChips(
  draft: { missing?: string[]; zone?: string; category?: string } | undefined,
  items: Item[],
  lang: Locale,
): QuickChip[] {
  const field = draft?.missing?.[0];
  if (!field || !items.length) return [];
  if (field === "zone") {
    return Array.from(
      new Set(
        items
          .filter((i) => !draft?.category || i.code === draft.category)
          .map((i) => i.zone),
      ),
    ).map((zone) => {
      const label = zoneText(zone, lang);
      return { field: "zone", value: zone, label, text: label };
    });
  }
  if (field === "category") {
    const pool = draft?.zone
      ? items.filter((i) => i.zone === draft.zone)
      : items;
    const seen = new Map<string, string>();
    for (const item of pool) {
      if (!seen.has(item.code))
        seen.set(item.code, categoryText(item.code, lang, item.label));
    }
    return Array.from(seen, ([value, label]) => ({
      field: "category",
      value,
      label,
      text: label,
    }));
  }
  if (field === "urgency") {
    const rows: [string, string][] =
      lang === "en"
        ? [
            ["Low", "low"],
            ["Normal", "normal"],
            ["Urgent", "urgent"],
          ]
        : lang === "mr"
          ? [
              ["कमी", "कमी"],
              ["सामान्य", "सामान्य"],
              ["तातडीचे", "तातडीचे"],
            ]
          : [
              ["कम", "कम"],
              ["सामान्य", "सामान्य"],
              ["तुरंत", "तुरंत"],
            ];
    return rows.map(([label, text], index) => ({
      field: "urgency",
      value: ["low", "normal", "high"][index],
      label,
      text,
    }));
  }
  if (field === "affected") {
    return [1, 2, 5, 10].map((n) => ({
      field: "affected",
      value: String(n),
      label: String(n),
      text:
        lang === "mr" ? `${n} लोक` : lang === "hi" ? `${n} लोग` : `${n} people`,
    }));
  }
  return [];
}
