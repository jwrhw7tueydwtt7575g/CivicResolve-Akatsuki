// Click-through verification of the Area Map & civic status feed in the real
// Electron renderer against the local stack (Datasets pack + demo advisories).
// Run after: make pack (or compose up) + python -m services.api.app.advisories --seed-demo
import { _electron as electron } from "playwright";
import { execSync } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
process.loadEnvFile("../Backend/.env");

// Restore the two demo advisories this script mutates so repeat runs start
// from the same baseline as a freshly seeded stack.
execSync(
  `docker compose --project-directory ../Backend -f ../Other_Files/compose.yaml exec -T db psql -U civic -d civic -v ON_ERROR_STOP=1 -q -c "delete from advisory_feedback where advisory_id in ('demo-nanded-water','demo-bhokar-road'); update regional_advisories a set version=1, updated=now(), verified_at=now(), estimated_completion_at=now() + case a.id when 'demo-nanded-water' then interval '6 hours' else interval '-3 hours' end, status=case a.id when 'demo-nanded-water' then 'IN_PROGRESS' else 'DELAYED' end, resolved_at=null, confirm_count=0, audit_id=coalesce((select id from audit where trace=a.id and decision->>'reason'='demo seed advisory' order by created desc limit 1), a.audit_id) where a.id in ('demo-nanded-water','demo-bhokar-road')"`,
  { stdio: "inherit" },
);

const app = await electron.launch({
  args: [
    resolve("apps/desktop"),
    "--user-data-dir=" + resolve(".cache/map-e2e"),
  ],
  chromiumSandbox: true,
  timeout: 30000,
});
const page = await app.firstWindow();
page.setDefaultTimeout(20000);
const pause = (ms) => page.waitForTimeout(ms);
async function login(name) {
  await page.locator("form input").first().fill(name);
  await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await page.locator("form button.primary").click();
  await page.waitForSelector("header");
  await pause(1500);
}
async function pin(zone, prefix) {
  const target = page.locator(`g.taluka[aria-label^="${prefix}"]`);
  await target.locator("path.pin").click();
  assert.equal(await target.getAttribute("aria-pressed"), "true", zone);
}
async function openDrawerAdvisory(text) {
  await page
    .locator(".regionPanel .advisory h4")
    .filter({ hasText: text })
    .first()
    .waitFor();
  await pause(400);
}
async function ensureRail() {
  if ((await page.getByRole("button", { name: /· Sign out/ }).count()) === 0) {
    await page.locator("header button[aria-expanded]").first().click();
    await pause(600);
  }
}
try {
  await page.waitForSelector("form");
  // 1. Citizen: Area Map, Nanded pin, advisory, ETA and Verified-by popover.
  await login("citizen");
  await page
    .locator("header")
    .getByRole("button", { name: "Area Map" })
    .click();
  await page.waitForSelector("svg.talukaMap");
  await page.waitForSelector("g.taluka");
  await pause(1500);
  assert.equal(await page.locator("path.boundary").count(), 16);
  assert.equal(await page.locator(".talukaMap image").count(), 0);
  await page.getByRole("button", { name: "Satellite", exact: true }).click();
  assert.equal(await page.locator(".talukaMap image").count(), 1);
  const radar = page.getByRole("button", { name: "Breach radar", exact: true });
  await radar.click();
  assert.equal(await page.locator(".forecast .legend i").count(), 5);
  await radar.click();
  await pin("Nanded", "Nanded");
  await page.getByRole("button", { name: "Streets", exact: true }).click();
  assert.equal(await page.locator(".talukaMap image").count(), 0);
  await page.getByRole("button", { name: "Zoom in" }).click();
  assert.ok(
    (await page.locator(".talukaMap").getAttribute("viewBox")).endsWith(
      "500 500",
    ),
  );
  await page.getByRole("button", { name: "Reset map" }).click();
  await page.getByRole("button", { name: "Satellite", exact: true }).click();
  await openDrawerAdvisory("Water supply maintenance in Nanded");
  const nandedPanel = await page.locator(".regionPanel").textContent();
  assert.match(nandedPanel, /On track/);
  assert.match(nandedPanel, /Est\. done in/);
  await page.locator(".regionPanel .verified").first().click();
  const audit = await page.locator(".regionPanel .audit").first().textContent();
  assert.match(audit, /UTC/);
  assert.match(audit, /audit /);
  assert.match(audit, /v1/);
  await page.screenshot({ path: ".cache/map-nanded.png" });

  // 2. Bhokar pin: delayed road advisory with overdue ETA state.
  await pin("Bhokar", "Bhokar");
  await openDrawerAdvisory("Road repair delayed in Bhokar");
  const bhokarPanel = await page.locator(".regionPanel").textContent();
  assert.match(bhokarPanel, /Delayed/);

  // 3. Citizen feedback vote persists across a region refetch.
  const drawer = page.locator(".regionPanel");
  const voteBtn = drawer.getByRole("button", { name: /Still active/ });
  const before = await voteBtn.textContent();
  await voteBtn.click();
  await page.waitForFunction((prev) => {
    const b = [...document.querySelectorAll(".regionPanel button")].find((x) =>
      /Still active/.test(x.textContent || ""),
    );
    return b && b.textContent !== prev;
  }, before);
  const after = await drawer
    .getByRole("button", { name: /Still active/ })
    .textContent();
  assert.match(after, /\(1\)/);
  await pin("Loha", "Loha");
  await openDrawerAdvisory("Streetlight restoration verified in Loha");
  await pin("Bhokar", "Bhokar");
  await openDrawerAdvisory("Road repair delayed in Bhokar");
  assert.equal(
    await drawer.getByRole("button", { name: /Still active/ }).textContent(),
    after,
  );

  // 4. Region filter pills dim non-matching talukas.
  const dimmed = (zone) =>
    page
      .locator(`g.taluka[aria-label^="${zone}:"]`)
      .evaluate((el) => el.classList.contains("dim"));
  assert.equal(await dimmed("Ardhapur"), false);
  await page
    .getByRole("button", { name: "Verified only", exact: true })
    .click();
  assert.equal(await dimmed("Ardhapur"), true);
  assert.equal(await dimmed("Bhokar"), false);
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("C004");
  assert.equal(await dimmed("Nanded"), false);
  assert.equal(await dimmed("Bhokar"), true);
  await page.getByRole("button", { name: "All", exact: true }).click();

  // 5. Marathi + dark mode + 510px narrow width, zero horizontal overflow.
  await page.locator('select[aria-label="Language"]').selectOption("mr");
  await page.getByRole("button", { name: "Theme" }).click();
  await pause(500);
  await page.screenshot({ path: ".cache/map-mr-dark.png" });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(520, 700),
  );
  const protocol = await page.context().newCDPSession(page);
  await protocol.send("Emulation.setDeviceMetricsOverride", {
    width: 510,
    height: 700,
    mobile: false,
    deviceScaleFactor: 1,
  });
  await pause(600);
  assert.equal(await page.evaluate(() => window.innerWidth), 510);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 0, `horizontal overflow ${overflow}px at 510px`);
  await page.screenshot({ path: ".cache/map-narrow-mr-dark.png" });
  await protocol.send("Emulation.clearDeviceMetricsOverride");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1240, 800),
  );
  await page.locator('select[aria-label="Language"]').selectOption("en");
  await page.getByRole("button", { name: "Theme" }).click();
  await pause(500);

  // 6. Ask chatbot about Bhokar -> grounded region card -> Open on map jumps back.
  await page.getByRole("button", { name: /Ask chatbot about Bhokar/ }).click();
  await page.locator(".regionCard").waitFor();
  const card = await page.locator(".regionCard").textContent();
  assert.match(card, /Bhokar/);
  assert.match(card, /Road repair delayed in Bhokar/);
  await page.screenshot({ path: ".cache/chat-region-card.png" });
  await page.getByRole("button", { name: /Open on map · Bhokar/ }).click();
  await page.waitForSelector("svg.talukaMap");
  await openDrawerAdvisory("Road repair delayed in Bhokar");

  // 7. Officer (water, D002 Nanded) updates ETA -> citizen sees it live.
  await ensureRail();
  await page.getByRole("button", { name: /citizen · Sign out/ }).click();
  await page.waitForSelector("form");
  await login("water");
  const stage = page.locator(".officerStage");
  const search = stage.locator('input[type="search"]').first();
  await search.waitFor();
  await search.fill("unmatched-" + Date.now());
  await page.getByText("No matching cases").waitFor();
  await search.fill("");
  const openFilter = stage
    .locator(".mapStatusBar button")
    .filter({ hasText: /^Submitted/ })
    .first();
  await openFilter.click();
  assert.equal(await openFilter.getAttribute("aria-pressed"), "true");
  await page
    .locator(".officerRail")
    .getByRole("button", { name: "Insights" })
    .click();
  await page.locator("details.areaUpdates").waitFor();
  assert.equal(
    await page.locator("details.areaUpdates").getAttribute("open"),
    null,
  );
  await page.locator("details.areaUpdates > summary").click();
  await page.locator(".verifyBox").waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".verifyBox select option")].some((o) =>
      (o.textContent || "").includes("Water supply maintenance in Nanded"),
    ),
  );
  const verifySelect = page.locator(".verifyBox select").first();
  const optionValue = await verifySelect
    .locator("option", { hasText: "Water supply maintenance in Nanded" })
    .getAttribute("value");
  await verifySelect.selectOption(optionValue);
  await page
    .locator('.verifyBox input[type="datetime-local"]')
    .fill("2027-03-15T10:30");
  await page.locator('.verifyBox input[type="checkbox"]').check();
  await page
    .locator(".verifyBox")
    .getByRole("button", { name: "Update ETA" })
    .click();
  await page.waitForFunction(() =>
    (document.querySelector(".verifyBox")?.textContent || "").includes("v2"),
  );
  await page.screenshot({ path: ".cache/officer-update.png" });

  await ensureRail();
  await page.getByRole("button", { name: /water · Sign out/ }).click();
  await page.waitForSelector("form");
  await login("citizen");
  await page
    .locator("header")
    .getByRole("button", { name: "Area Map" })
    .click();
  await pin("Nanded", "Nanded");
  await openDrawerAdvisory("Water supply maintenance in Nanded");
  const updated = await page.locator(".regionPanel").textContent();
  assert.match(updated, /2027/);
  await page.locator(".regionPanel .verified").first().click();
  assert.match(
    await page.locator(".regionPanel .audit").first().textContent(),
    /v2/,
  );
  await page.screenshot({ path: ".cache/map-officer-verified.png" });
  console.log("MAP E2E PASSED");
} finally {
  await app.close();
}
