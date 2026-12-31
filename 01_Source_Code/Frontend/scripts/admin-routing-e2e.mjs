// Run after npm run build -w desktop. All writes use a temporary, seeded database.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
mkdirSync(".cache", { recursive: true });
const folder = mkdtempSync(resolve(".cache", "admin-routing-"));
const env = {
  ...process.env,
  MODE: "development",
  DATABASE_URL: "sqlite+aiosqlite:///" + folder + "/api.db",
  JWT_KEY: randomUUID(),
  VAULT_KEY: randomBytes(32).toString("base64url"),
  DEMO_PASSWORD: randomUUID(),
  LANGFUSE_PUBLIC_KEY: "",
  LANGFUSE_SECRET_KEY: "",
  LANGFUSE_HOST: "",
  LANGFUSE_BASE_URL: "",
  SARVAM_API_KEY: "",
  CMD_API_KEY: "",
  GEMINI_API_KEY: "",
  NEWS_FEED_ENABLED: "0",
  SITE_INBOX: folder + "/site.db",
  MODEL_VERSION: "",
  E5_PATH: "",
  E5_VERSION: "",
  VISION_PROVIDER: "off",
  OPENBLAS_NUM_THREADS: "1",
  PORT: "0",
};
for (const args of [
  ["alembic", "upgrade", "head"],
  ["python", "-m", "services.api.app.importer", "Datasets", "--seed"],
  ["python", "-m", "services.api.app.seed_officer_demo", "--seed"],
]) {
  execFileSync("uv", ["run", "--directory", "../Backend", ...args], { env, stdio: "inherit" });
}
const services = [];
async function start(command, args) {
  const child = spawn(command, args, {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  services.push(child);
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error("Startup timeout")), 30000);
    const ready = (chunk) => {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url) {
        clearTimeout(timer);
        ok(url);
      }
    };
    child.stdout.on("data", ready);
    child.stderr.on("data", ready);
    child.stderr.on("data", (chunk) => {
      if (process.env.CIVIC_TEST_DEBUG) process.stderr.write(chunk);
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      fail(Error("Exited " + code));
    });
  });
}
let browser;
try {
  const api = await start("uv", [
    "run", "--directory", "../Backend",
    "uvicorn",
    "services.api.app.main:app",
    "--port",
    "0",
    "--no-access-log",
  ]);
  env.SITE_API_PORT = new URL(api).port;
  const site = await start(process.execPath, ["apps/site/server.mjs"]);
  browser = await chromium.launch();
  const errors = [];
  async function login(account, width = 1440) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(12000);
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 400) errors.push(res.url() + " " + res.status());
    });
    await page.goto(site + "/app/");
    await page.locator("form input").first().fill(account);
    await page.locator("input[type=password]").fill(env.DEMO_PASSWORD);
    await page.locator("form button.primary").click();
    await page
      .locator(account === "citizen" ? "#composer" : ".officerShell")
      .waitFor();
    return page;
  }
  const admin = await login("admin");
  const water = admin.locator(".deptTile").filter({ hasText: "Water supply" });
  await water.waitFor();
  await admin.screenshot({ path: folder + "/admin.png" });
  await admin.locator(".expandDepartments").click();
  assert.equal(
    await admin.locator(".deptStrip.expanded .deptTile").count(),
    16,
  );
  await water.click();
  await admin
    .locator(".adminGroups button")
    .filter({ hasText: "Supervisor" })
    .click();
  await admin.locator(".adminStaffRow").filter({ hasText: "lead" }).click();
  assert.equal(
    await admin.locator(".adminFilters select").last().inputValue(),
    "Nanded",
  );
  await admin
    .locator(".officerRail button")
    .filter({ hasText: "History" })
    .click();
  await admin.locator(".historySummary").waitFor();
  assert.equal(
    await admin
      .locator(".queueRow")
      .filter({ hasNotText: "Water supply" })
      .count(),
    0,
  );
  await admin.locator(".officerRail button").filter({ hasText: "Map" }).click();
  const issue = (page) => page.locator(".queueRow").filter({ hasText: "W001" });
  await issue(admin).click();
  await admin.locator(".transfer summary").click();
  await admin.locator(".transfer select").first().selectOption("D001");
  assert.equal(
    await admin
      .locator(".transfer select")
      .last()
      .locator('option[value="C003"]')
      .count(),
    0,
  );
  await admin.locator(".transfer select").last().selectOption("C001");
  await admin.locator(".transfer .primary").scrollIntoViewIfNeeded();
  await admin.screenshot({ path: folder + "/review.png" });
  const sent = admin.waitForResponse((r) => r.url().endsWith("/transfer"));
  await admin.locator(".transfer .primary").click();
  assert.equal((await sent).status(), 200);
  await admin.locator(".adminOverview [role=status]").waitFor();
  await issue(admin).waitFor();
  assert.match(await issue(admin).innerText(), /Potholes/);
  const old = await login("water");
  await old.locator(".queueRow").first().waitFor();
  assert.equal(await issue(old).count(), 0);
  const roads = await login("roads");
  await issue(roads).click();
  await roads.locator(".smartCard").waitFor();
  assert.equal(await roads.locator(".transfer").count(), 0);
  await admin.setViewportSize({ width: 390, height: 844 });
  for (const lang of ["en", "mr", "hi"]) {
    await admin.selectOption("header select[aria-label=Language]", lang);
    await admin.locator(".adminFilters select").first().selectOption("");
    await admin.locator(".deptTile").first().click();
    await admin.locator(".queueRow").first().click();
    await admin.locator("dialog[open] .transfer").waitFor();
    await admin.keyboard.press("Escape");
    assert.equal(
      await admin.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      0,
    );
    await admin
      .locator(".officerStage")
      .evaluate((stage) => stage.scrollTo(0, 0));
    const widths = await admin.locator(".caseList").evaluate((list) => ({
      overflow: list.scrollWidth - list.clientWidth,
      search: list.querySelector('input[type="search"]').clientWidth,
    }));
    assert.equal(widths.overflow, 0, lang + " case list must fit");
    assert.ok(widths.search >= 120, lang + " search needs room");
    await admin.screenshot({ path: folder + "/" + lang + ".png" });
  }
  const district = await login("district");
  await district.locator(".caseViews .mapPoint.approx").first().waitFor();
  await district.screenshot({ path: folder + "/district.png" });
  const citizen = await login("citizen");
  const photo = execFileSync(
    "uv",
    [
      "run", "--directory", "../Backend",
      "python",
      "-c",
      `
from PIL import Image
import sys
exif=Image.Exif()
exif[34853]={1:"N",2:(19,9,36),3:"E",4:(77,18,36)}
Image.new("RGB",(48,48),"blue").save(sys.stdout.buffer,"JPEG",exif=exif)
`,
    ],
    { env },
  );
  await citizen.locator("#file").setInputFiles({
    name: "nanded.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  const attached = citizen.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().endsWith("/evidence"),
  );
  await citizen.locator(".photoPanel .primary").click();
  const receipt = await (await attached).json();
  assert.equal(receipt.geotag.zone, "Nanded");
  await citizen
    .getByText(/What problem does it show/)
    .first()
    .waitFor();
  await citizen.locator(".intakeSidebar .ownPin").first().waitFor();
  await citizen.locator(".pinMap").first().scrollIntoViewIfNeeded();
  await citizen.screenshot({ path: folder + "/photo.png" });
  async function message(text) {
    await citizen.locator("#composer").fill(text);
    await citizen.locator(".composer .send:enabled").last().waitFor();
    const sent = citizen.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().endsWith("/messages"),
    );
    await citizen.locator(".composer .send").last().click();
    const response = await sent;
    assert.equal(response.status(), 200);
    await citizen.waitForFunction(
      () => document.querySelector("#composer")?.value === "",
    );
    return (await response.json()).draft;
  }
  assert.equal((await message("this photo")).description, "");
  const issueText = "water is not coming from the tap";
  assert.equal((await message(issueText)).description, issueText);
  const draft = await message("5");
  assert.deepEqual(
    [draft.description, draft.zone, draft.lat, draft.lon, draft.affected],
    [issueText, "Nanded", 19.16, 77.31, 5],
  );
  await citizen.screenshot({ path: folder + "/autofill.png" });
  await citizen.keyboard.press("Control+m");
  await citizen.locator(".mapWrap > button").first().click();
  const view = (
    await citizen.locator("dialog .civicMap > svg").getAttribute("viewBox")
  )
    .split(" ")
    .map(Number);
  assert.ok(view[2] <= 1000);
  await citizen.screenshot({ path: folder + "/map.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Passed admin routing, history, destination permissions and 390px checks",
    folder,
  );
} finally {
  await browser?.close();
  for (const service of services) service.kill();
}
