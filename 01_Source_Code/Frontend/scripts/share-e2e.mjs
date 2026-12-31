import { _electron as electron, chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import assert from "node:assert/strict";
process.loadEnvFile("../Backend/.env");

const apiBase = "http://127.0.0.1:8741/api/v1";
async function api(path, token, body, method) {
  const res = await fetch(apiBase + "/" + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Error(
      `${method ?? "POST"} ${path} → ${res.status} ${JSON.stringify(data)}`,
    );
  return { status: res.status, data };
}
async function tokenFor(account) {
  const r = await api("auth", "", {
    account,
    password: process.env.DEMO_PASSWORD,
  });
  return r.data.token;
}
async function createCase(account, { description, category, zone }) {
  const token = await tokenFor(account);
  const session = await api("intake/sessions", token, {});
  const chat = session.data.chat;
  await api(
    `intake/sessions/${chat}/draft`,
    token,
    {
      version: 0,
      description,
      category,
      zone,
      urgency: "normal",
      affected: 3,
    },
    "PUT",
  );
  const confirmed = await api(`intake/sessions/${chat}/confirm`, token, {
    version: 1,
    confirm: true,
    operation: randomUUID(),
  });
  return { chat, ref: confirmed.data.ref, token };
}

const stamp = Date.now().toString(36);
const description = "Water supply outage " + stamp;
const { ref } = await createCase("citizen", {
  description,
  category: "C004",
  zone: "Nanded",
});
const other = "Water leakage " + stamp;
await createCase("citizen", {
  description: other,
  category: "C004",
  zone: "Nanded",
});
const privateCase = await createCase("citizen", {
  description: "Confidential safety report " + stamp,
  category: "C017",
  zone: "Nanded",
});
const officer = await tokenFor("water");
const base = "http://127.0.0.1:4173/app/";
async function login(page) {
  page.setDefaultTimeout(15000);
  await page.locator("form input").first().fill("citizen");
  await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await page.locator("form button.primary").click();
  await page.waitForSelector("header");
  await page.waitForFunction(() => window.__sseLive === true);
}
const app = await electron.launch({
  args: [
    resolve("apps/desktop"),
    "--user-data-dir=" + resolve(".cache/share-electron-" + stamp),
  ],
  chromiumSandbox: true,
});
try {
  const page = await app.firstWindow();
  await login(page);
  await page.locator("aside button.history", { hasText: description }).click();
  await page
    .locator(".receipt")
    .getByRole("button", { name: "Share tracking link" })
    .click();
  const modal = page.locator("dialog[open]");
  assert.equal(
    await modal.locator("p").innerText(),
    base + "?ref=" + ref + "&lang=en",
  );
  await modal.getByText("Link copied").waitFor({ timeout: 3000 });
  assert.equal(
    await app.evaluate(({ clipboard }) => clipboard.readText()),
    base + "?ref=" + ref + "&lang=en",
  );
  assert.ok(
    await modal.locator("img").evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth > 0 && img.src.startsWith("data:image/svg+xml");
    }),
  );
  await page.screenshot({ path: ".cache/share-qr.png" });
  console.log("Electron share passed");
} finally {
  await app.close();
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(base + "#ref=" + privateCase.ref);
  await page.locator("form .tracker [role=alert]").waitFor();
  assert.equal(await page.locator("form .tracker button").count(), 0);
  await page.goto(base + "?ref=" + ref + "&lang=mr");
  await page.locator("form .tracker li").first().waitFor();
  await login(page);
  const timeline = page.locator("aside .tracker");
  await timeline.locator("li").first().waitFor();
  assert.equal(await timeline.locator("input").inputValue(), ref);
  assert.match(await timeline.innerText(), /सादर केले/);
  await page.screenshot({ path: ".cache/share-timeline.png" });
  console.log("Marathi timeline passed");
  const history = page.locator("aside button.history");
  await history.filter({ hasText: description }).click();
  await history.filter({ hasText: other }).click();
  await page.locator(".receipt").waitFor();
  const badge = page.locator(".notificationBell");
  const count = Number(await badge.innerText());
  const start = Date.now();
  await api("officer/" + ref + "/messages", officer, {
    text: "A team is inspecting the water line.",
    operation: randomUUID(),
  });
  const toast = page.locator(".noticeToast", { hasText: ref });
  await toast.waitFor({ timeout: Math.max(1, 3000 - (Date.now() - start)) });
  assert.equal(Number(await badge.innerText()), count + 1);
  assert.ok(await page.evaluate(() => window.__sseLive === true));
  await history
    .filter({ hasText: description })
    .locator(".unreadDot")
    .waitFor();
  console.log("Live badge and toast passed in", Date.now() - start, "ms");
  await page.screenshot({ path: ".cache/share-notice.png" });
  await toast.getByRole("button").click();
  await page.locator(".receipt", { hasText: ref }).waitFor();
  assert.equal(Number(await badge.innerText()), count);
  const fallback = await browser.newPage();
  const stream = "**/events/stream?*";
  await fallback.route(stream, (route) => route.abort());
  await fallback.goto(base + "#ref=" + ref);
  await fallback.locator("form .tracker li").first().waitFor();
  await fallback.locator("form input").first().fill("citizen");
  await fallback.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await fallback.locator("form button.primary").click();
  const chats = fallback.locator("aside button.history");
  await chats.filter({ hasText: description }).click();
  await chats.filter({ hasText: other }).click();
  await fallback.waitForFunction(() => window.__sseLive === false);
  await api("officer/" + ref + "/messages", officer, {
    text: "The team will check the supply valve.",
    operation: randomUUID(),
  });
  await fallback
    .locator(".noticeToast", { hasText: ref })
    .waitFor({ timeout: 4500 });
  await fallback.locator(".notificationBell").click();
  await fallback.locator(".receipt", { hasText: ref }).waitFor();
  await fallback.unroute(stream);
  await fallback.waitForFunction(() => window.__sseLive === true);
  assert.equal(
    await chats.filter({ hasText: description }).locator(".unreadDot").count(),
    0,
  );
  console.log(
    "Private link, hash, polling fallback, bell and reconnect passed",
  );
} finally {
  await browser.close();
}
