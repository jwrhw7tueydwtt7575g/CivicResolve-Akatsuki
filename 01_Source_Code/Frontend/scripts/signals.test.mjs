import test from "node:test";
import assert from "node:assert/strict";
import {
  signalLabels,
  impactText,
  scanText,
  newsLabel,
} from "../packages/contracts/signals.ts";
import { reportLabels } from "../packages/contracts/areaReports.ts";
for (const lang of ["mr", "hi"]) {
  test(
    lang + " shows localized impact, photo, news, team and reporting labels",
    () => {
      const k = signalLabels(lang),
        report = reportLabels(lang);
      const result = impactText(
        {
          tier: "high",
          source: "rules",
          dimensions: { safety: 90, congestion: 25 },
          rationale: "English",
        },
        lang,
      );
      const scan = scanText(
        {
          ai_generated: true,
          source: "forensics",
          signals: ["Generator metadata detected"],
          score: 1,
          blocked: true,
        },
        lang,
      );
      for (const value of [
        k.review,
        k.only,
        k.service.water,
        result.rationale,
        result.tier,
        result.source,
        ...scan,
        newsLabel({ synthetic: true }, lang),
        report.preview,
        report.source.manual,
        report.send(2),
      ])
        assert.match(value, /[\u0900-\u097f]/u);
      assert.notEqual(report.source.rules, report.source.manual);
      assert.equal(scan.at(-1), k.blocked);
    },
  );
}
