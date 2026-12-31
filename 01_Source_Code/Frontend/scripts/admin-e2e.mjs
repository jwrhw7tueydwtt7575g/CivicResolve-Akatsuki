// Live admin workspace verification against the running Compose stack.
// Run after seeding officer demo cases: node scripts/admin-e2e.mjs
import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
process.loadEnvFile("../Backend/.env");

const out = ".cache/admin-e2e";
mkdirSync(out, { recursive: true });
const app = await electron.launch({
  args: [
    resolve("apps/desktop"),
    "--user-data-dir=" + resolve(".cache/admin-e2e-profile"),
  ],
  chromiumSandbox: true,
  timeout: 30000,
});
const page = await app.firstWindow();
page.setDefaultTimeout(20000);
const pause = (ms) => page.waitForTimeout(ms);
const errors = [];
page.on("pageerror", (error) => {
  errors.push(error.message);
  console.error("pageerror:", error.message);
});
page.on("console", (message) => {
  if (message.type() === "error") {
    errors.push(message.text());
    console.error("console:", message.text());
  }
});
try {
  await page.waitForSelector("form");
  await page.locator("form input").first().fill("admin");
  await page.locator("input[type=password]").fill(process.env.DEMO_PASSWORD);
  await page.locator("form button.primary").click();
  await page.waitForSelector("header");
  await page.locator(".adminOverview").waitFor();
  await pause(500);

  assert.equal(await page.locator(".officerShell").count(), 1);
  assert.match(
    await page.locator(".adminOverview").innerText(),
    /Admin operations/,
  );
  assert.equal(await page.locator(".adminKpi").count(), 5);
  assert.match(
    await page.locator(".adminOverview").innerText(),
    /District overview/,
  );
  assert.equal(
    await page.locator(".adminTeam").evaluate((el) => el.open),
    false,
  );
  assert.equal(await page.locator(".adminStaffRow").first().isVisible(), false);
  await page.locator(".adminTeam summary").click();
  await page.locator(".adminStaffRow").first().waitFor({ state: "visible" });
  const staffText = await page.locator(".adminStaffGrid").innerText();
  for (const account of ["water", "lead", "water_head", "admin"]) {
    assert.match(staffText, new RegExp("\\b" + account + "\\b"), account);
  }
  await page.locator(".adminTeam summary").click();

  // Map + queue are rendered; department/zone filters narrow the queue.
  await page.locator(".civicMap svg").first().waitFor();
  assert.ok((await page.locator(".caseList .queueRow").count()) > 5);
  const allRows = await page.locator(".caseList .queueRow").count();
  await page
    .locator('.adminFilters select[aria-label="Department"]')
    .selectOption("D002");
  await page.waitForFunction(
    (count) => document.querySelectorAll(".caseList .queueRow").length < count,
    allRows,
  );
  const deptRows = await page.locator(".caseList .queueRow").count();
  assert.ok(deptRows > 5 && deptRows < allRows);
  await page
    .locator('.adminFilters select[aria-label="Area"]')
    .selectOption("Nanded");
  const zoneRows = await page.locator(".caseList .queueRow").count();
  assert.ok(zoneRows > 0 && zoneRows <= deptRows);
  assert.equal(await page.locator(".caseList .queueRow").first().count(), 1);
  await page.screenshot({ path: out + "/admin-1440.png" });

  // Open a cross-department case from the filtered queue.
  await page.locator(".caseList .queueRow").first().click();
  await page.locator(".smartCard").waitFor();
  const casePanel = await page.locator(".smartCard").innerText();
  assert.match(casePanel, /CR-[A-Z0-9]{8,}/);
  assert.match(casePanel, /D002/);
  assert.equal(
    await page
      .locator(".smartCard")
      .getByText(/Unmask/i)
      .count(),
    0,
  );
  assert.equal(
    await page
      .locator(".smartCard")
      .getByText(/Protected/i)
      .count(),
    0,
  );
  await page.screenshot({ path: out + "/admin-case.png" });
  await page.keyboard.press("Escape");

  // Marathi + dark responsive layout without horizontal overflow.
  await page.selectOption('header select[aria-label="Language"]', "mr");
  await page.getByRole("button", { name: "Theme" }).click();
  await pause(500);
  await page.locator(".adminOverview").waitFor();
  assert.match(await page.locator(".adminOverview").innerText(), /प्रशासकीय/);
  await page.screenshot({ path: out + "/admin-mr-dark-1440.png" });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(520, 760),
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 510,
    height: 760,
    mobile: false,
    deviceScaleFactor: 1,
  });
  await pause(600);
  assert.equal(await page.evaluate(() => window.innerWidth), 510);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 0, "horizontal overflow " + overflow + "px at 510px");
  await page.locator(".officerKpis").waitFor();
  assert.ok(
    await page
      .locator(".officerKpis")
      .evaluate((el) => el.getBoundingClientRect().top < 760),
  );
  await page.screenshot({ path: out + "/admin-mr-dark-510.png" });
  await page.locator(".civicMap svg").first().scrollIntoViewIfNeeded();
  assert.ok(
    await page
      .locator(".civicMap svg")
      .first()
      .evaluate((el) => {
        const box = el.getBoundingClientRect();
        return box.height > 200 && box.top < innerHeight && box.bottom > 0;
      }),
  );
  await page.screenshot({ path: out + "/admin-mr-dark-map-510.png" });
  await page.locator(".officerStage").evaluate((el) => (el.scrollTop = 0));
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1240, 800),
  );

  // Reset filters and confirm the overview remains functional in English.
  await page.selectOption('header select[aria-label="Language"]', "en");
  await page.getByRole("button", { name: "Theme" }).click();
  await page
    .locator('.adminFilters select[aria-label="Department"]')
    .selectOption("");
  await page
    .locator('.adminFilters select[aria-label="Area"]')
    .selectOption("");
  assert.ok((await page.locator(".caseList .queueRow").count()) === allRows);
  assert.deepEqual(errors, []);
  console.log("Passed admin workspace checks", {
    allRows,
    deptRows,
    zoneRows,
    screenshots: out,
  });
} finally {
  await app.close();
}
