import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

mkdirSync(".cache", { recursive: true });
const folder = mkdtempSync(".cache/site-test-");
const dbPath = folder + "/inbox.sqlite";
const server = spawn(process.execPath, ["apps/site/server.mjs"], {
  env: { ...process.env, PORT: "0", SITE_INBOX: dbPath },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [line] = await once(server.stdout, "data");
  const base = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  for (const lang of ["en", "hi", "mr"]) {
    for (const width of [320, 390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + "/?lang=" + lang);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator("html").getAttribute("lang"), lang);
      await page.selectOption("#preview-zone", "Nanded");
      assert.equal(
        await page.locator(".area-demo:visible text").first().textContent(),
        "62",
      );
      assert.equal(
        await page.locator(".area-demo:visible .demo-stat").count(),
        4,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
        0,
        lang + width,
      );
      if (width === 390 || width === 1440) {
        await page.evaluate(async () => {
          await Promise.all(
            [...document.images]
              .filter((i) => !i.closest("dialog"))
              .map((i) => {
                i.loading = "eager";
                return i.decode();
              }),
          );
        });
        await page.screenshot({
          path: folder + "/" + lang + width + ".png",
          fullPage: true,
        });
      }
    }
  }
  await page.selectOption(".locale select", "en");
  await page.waitForURL("**/?lang=en");
  await page.click("#tour");
  await page.click("#next");
  await page
    .locator(".slide:visible h3")
    .filter({ hasText: "Review or join" })
    .waitFor();
  await page.keyboard.press("Escape");
  await page.click('[data-slide="2"]');
  assert.equal(
    await page.locator("#preview img").getAttribute("src"),
    base + "/thread.jpg",
  );
  await page.click(".hero a");
  await page.waitForURL("**#downloads");
  const links = await page
    .locator("[download]")
    .evaluateAll((els) => els.map((e) => e.href));
  for (const link of links) {
    const response = await fetch(link, { method: "HEAD" });
    assert.ok(
      response.ok && Number(response.headers.get("content-length")) > 1e6,
    );
    assert.match(response.headers.get("content-disposition"), /attachment/);
  }
  await page.setViewportSize({ width: 390, height: 860 });
  await page.click("#menu");
  await page.click('nav a[href="#contact"]');
  await page.fill("input[type=email]", "test@example.invalid");
  await page.fill(
    "textarea",
    "This message only belongs in an isolated test inbox.",
  );
  await page.click("form button");
  await page.getByText(/Message received/).waitFor();
  const db = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(
    db.prepare("select email from messages").get().email,
    "test@example.invalid",
  );
  db.close();
  for (const [origin, status] of [
    ["https://example.invalid", 403],
    [base, 422],
  ]) {
    const res = await fetch(base + "/contact", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(res.status, status);
  }
  // No-JS form fallback from the localhost alias redirects back to the page.
  const formReply = await fetch(base + "/contact", {
    method: "POST",
    redirect: "manual",
    headers: {
      origin: "http://localhost:" + new URL(base).port,
      "content-type": "application/x-www-form-urlencoded",
      accept: "text/html",
      "sec-fetch-site": "same-origin",
    },
    body: new URLSearchParams({
      email: "form@example.invalid",
      topic: "feedback",
      message: "Fallback form message should reach the inbox.",
    }),
  });
  assert.equal(formReply.status, 303);
  assert.match(formReply.headers.get("location"), /^\/\?sent=/);
  const inbox = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(
    inbox
      .prepare("select count(*) as n from messages where email = ?")
      .get("form@example.invalid").n,
    1,
  );
  inbox.close();
  await page.click("#menu");
  await page.click(".mobile-web");
  await page.locator("input[type=password]").first().waitFor();
  await page.screenshot({ path: folder + "/login.png" });
  if (process.env.SITE_TEST_API === "1") {
    process.loadEnvFile("../Backend/.env");
    await page.locator("form input").first().fill("citizen");
    await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
    await page.click("form button.primary");
    await page.waitForSelector("header");
    await page.locator("#composer").waitFor();
    for (const [width, height, lang] of [
      [320, 568, "hi"],
      [375, 812, "mr"],
      [430, 932, "en"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.selectOption("header select[aria-label=Language]", lang);
      await page.locator(".phoneBanner").waitFor();
      await page.waitForFunction(
        (code) => document.documentElement.lang === code,
        lang,
      );
      const overflow = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "header, main, .flow, .suggestions, footer, .composer",
          ),
        ]
          .filter((element) => element.scrollWidth > element.clientWidth + 1)
          .map((element) => element.className || element.tagName),
      );
      assert.deepEqual(overflow, [], lang + " at " + width);
      assert.ok(
        await page
          .locator(".send")
          .evaluate(
            (button) =>
              button.offsetHeight >= 44 &&
              button.offsetWidth >= 44 &&
              button.getBoundingClientRect().bottom <= innerHeight,
          ),
      );
    }
    await page.fill("#composer", "No water supply in Nanded");
    await page.click(".send");
    await page.locator(".quickChips button").first().waitFor();
    const draft = page.locator(".narrowDraft .draftCard");
    await draft.waitFor();
    assert.equal(await page.locator("dialog .draftFields").count(), 0);
    await draft.locator("button").first().click();
    await page.locator("dialog .draftFields textarea").waitFor();
    assert.ok(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await page.keyboard.press("Escape");
    await page.locator("dialog .draftFields textarea").waitFor({
      state: "detached",
    });
  }
  assert.deepEqual(errors, []);
  console.log(
    "Passed site checks",
    folder,
    links.length,
    "available installers",
  );
} finally {
  await browser?.close();
  server.kill();
}
