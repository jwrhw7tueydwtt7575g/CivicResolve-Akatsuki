// Record the real, sanitized API snapshots captured by submission.py.
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const dir = process.argv[2];
const data = JSON.parse(await readFile(join(dir, "run.json"), "utf8"));
const {
  routine: r,
  sensitive: s,
  anchor: a,
  duplicate: b,
  match: m,
  ai,
} = data;
const action = (kind) => r.actions.find((x) => x.kind === kind).id;
const slides = [
  [
    "CivicResolve",
    "Four reports, three decisions",
    "A synthetic run of the Nanded grievance service. Follow one routine request, one protected report and two reports of a water outage.",
    "Captured API responses",
    [
      ["Routine request", r.ref],
      ["Protected report", s.ref],
      ["First water report", a.ref],
      ["Similar report", b.ref],
    ],
  ],
  [
    "01   /   Routine service",
    "One confirmed request",
    "The citizen reviewed a digital receipt request. Replaying the same confirmation returned the same reference. The worker applied the category policy.",
    "POST   /intake/sessions/…/confirm",
    [
      ["Reference", r.ref],
      ["Service", r.category],
      ["Zone", r.zone],
      ["Policy", ai.outcome],
      ["Evidence", ai.evidence.join(", ")],
    ],
  ],
  [
    "01   /   Worker receipts",
    "A simulated delivery",
    "The worker recorded the order, an acknowledgement and a digital receipt. No department or messaging service received a request.",
    "GET   /grievances/" + r.ref,
    [
      ["Work order", action("work_order")],
      ["Acknowledgement", action("mock_ack")],
      ["Digital receipt", action("digital_receipt")],
      [
        "Receipt count",
        String(r.actions.filter((x) => x.kind === "digital_receipt").length),
      ],
    ],
  ],
  [
    "01   /   TrustLoop",
    "The reporter closes the case",
    "The worker checked the receipt against this order, department, trace and reference. The original reporter then accepted the result.",
    "POST   /grievances/…/confirm-resolution",
    [
      ["Verification", action("verified_mock_completion")],
      ["Worker result", r.state],
      [
        "Citizen decision",
        data.passport.find((x) => x.reason === "accepted").reason,
      ],
      ["Final state", data.closed],
    ],
  ],
  [
    "02   /   Protected report",
    "Human review required",
    "A protected category stops the automated workflow. The scoped reviewer could see the case. The utilities officer could not.",
    "GET   /officer/queue",
    [
      ["Reference", s.ref],
      ["Restricted", String(s.restricted)],
      ["State", s.state],
      [
        "Work orders",
        String(s.actions.filter((x) => x.kind === "work_order").length),
      ],
      [
        "Review receipt",
        s.actions.find((x) => x.kind === "review_required").id,
      ],
    ],
  ],
  [
    "03   /   Civic Pulse",
    "Two reports, one candidate",
    "The first report entered the water queue. A similar report arrived in the same area within the two-day window. The system paused for review.",
    "GET   /officer/queue   ·   duplicate",
    [
      ["First report", a.ref],
      ["Second report", b.ref],
      ["Service and area", m.service + " / " + m.zone],
      ["Text similarity", Math.round(m.similarity * 100) + "%"],
      ["Second report", b.state],
    ],
  ],
  [
    "03   /   Staff decision",
    "An officer approves the link",
    "Both references now point to the same incident. Each reporter retains an individual case. A common cause remains a hypothesis.",
    "POST   /officer/" + b.ref + "/link",
    [
      ["Incident", m.candidate],
      ["First reference", m.related[0]],
      ["Second reference", m.related[1]],
      ["After approval", data.approved],
    ],
  ],
  [
    "04   /   Decision Passport",
    "Inspect the decision",
    "The audit binds the policy outcome to a model version, evidence and a trace. Confidence is inapplicable to this deterministic rule.",
    "GET   /officer/" + r.ref + "/passport",
    [
      ["Actor", ai.actor],
      ["Model", ai.model],
      ["Decision", ai.outcome],
      ["Recorded", ai.at],
      ["Run", ai.run],
    ],
  ],
  [
    "04   /   Monitoring",
    "Follow the same run",
    "Langfuse returned the same run ID, branch results and decision as the audit. The SLA check monitors deadlines using rules.",
    "Langfuse   /   civicresolve-triage",
    [
      ["Trace", ai.trace],
      ["Five checks", Object.keys(ai.branches).join(" · ")],
      ["Gate", data.spans.includes("policy") ? ai.outcome : "missing"],
      ["Audit entries", String(data.passport.length)],
    ],
  ],
  [
    "CivicResolve   /   HackFusion",
    "Review the evidence",
    "Explore the case traces and receipts in the public monitoring page. All reports use synthetic fixtures. All dispatches and notifications are simulated.",
    "Run results",
    [
      ["Routine receipt", data.closed],
      ["Protected report", s.state],
      ["Approved group", m.related.length + " distinct references"],
      ["Trace checks", data.spans.length + " spans matched"],
    ],
  ],
];
const browser = await chromium.launch();
const size = { width: 1280, height: 720 };
const context = await browser.newContext({
  viewport: size,
  recordVideo: { dir: join(dir, "capture"), size },
});
const page = await context.newPage();
await page.setContent(`<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:#f4f8f7;font:22px Arial;color:#0c2f37;border-top:9px solid #057865}header,footer,main{display:flex;align-items:center;justify-content:space-between;margin:0 62px}header{height:104px;border-bottom:1px solid #bccecd}b{font-size:29px;letter-spacing:-1px}em{display:inline-grid;place-items:center;background:#08735f;color:white;width:40px;height:40px;border-radius:12px;font-style:normal;margin-right:10px}small{font-size:17px;color:#435e64}main{height:512px;gap:40px}section{width:430px}h1{font-size:55px;line-height:1.02;letter-spacing:-2px;margin:23px 0}p{line-height:1.5;color:#34565c}strong{color:#006453;letter-spacing:2px;text-transform:uppercase;font-size:16px}aside{flex:1;background:#0c343b;border-radius:22px;padding:29px 34px;color:white}code{color:#86eed2;font-size:18px}article{border-top:1px solid #376068;margin-top:15px;padding-top:12px;font:19px monospace;overflow-wrap:anywhere}label{display:block;color:#a8cccc;font:16px Arial;margin-bottom:5px}footer{height:86px;border-top:1px solid #bccecd}i{display:block;background:#008570;height:6px;position:fixed;bottom:0;left:0}</style><header><b><em>✓</em>CivicResolve</b><small>NANDED　 /　 SYNTHETIC DEMO　 /　 API REPLAY</small></header><main><section><strong></strong><h1></h1><p></p></section><aside></aside></main><footer><small>HackFusion　 ·　 Simulated services only</small><b id="count"></b></footer><i></i>`);
for (const [i, slide] of slides.entries()) {
  const bounds = await page.evaluate(
    ({ i, slide }) => {
      const [topic, title, copy, path, rows] = slide;
      const el = (s) => document.querySelector(s);
      el("strong").textContent = topic;
      el("h1").textContent = title;
      el("p").textContent = copy;
      const code = document.createElement("code");
      code.textContent = path;
      el("aside").replaceChildren(
        code,
        ...rows.map(([label, value]) => {
          const a = document.createElement("article"),
            l = document.createElement("label");
          l.textContent = label;
          a.append(l, value);
          return a;
        }),
      );
      el("#count").textContent = String(i + 1).padStart(2, "0") + " / 10";
      el("i").style.width = (i + 1) * 10 + "%";
      return [el("aside"), el("section")].every((e) => e.offsetHeight < 508);
    },
    { i, slide },
  );
  if (!bounds) throw Error("Slide exceeds frame " + i);
  if (!i) await page.screenshot({ path: join(dir, "poster.png") });
  await page.waitForTimeout(13200);
}
await context.close();
await page.video().saveAs(join(dir, "CivicResolve.webm"));
await page.video().delete();
await browser.close();
await writeFile(
  join(dir, "transcript.txt"),
  slides
    .map(([topic, title, copy, path, rows]) =>
      [topic, title, copy, path, ...rows.map((x) => x.join("  •  "))].join(
        "\n",
      ),
    )
    .join("\n\n"),
);
