import { _electron as electron } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";
process.loadEnvFile("../Backend/.env");
const app = await electron.launch({
  args: [resolve("apps/desktop"), "--user-data-dir=" + resolve(".cache/ui")],
  chromiumSandbox: true,
  timeout: 18000,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => console.log(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 200));
  });
  await page.waitForSelector("form");
  await page.screenshot({ path: ".cache/login.png" });
  await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await page.click("form button.primary");
  await page.waitForSelector("#composer");
  await page.waitForTimeout(1100);
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  await page.screenshot({ path: ".cache/home.png" });
  await page.fill("#composer", "आमच्या भागात पाणी येत नाही");
  await page.keyboard.press("Enter");
  await page.waitForSelector("article select");
  await page.screenshot({ path: ".cache/draft.png" });
  await page.locator("article select").nth(1).selectOption("Nanded");
  await page.locator("article select").nth(2).selectOption("normal");
  await page.locator("article input").fill("5");
  await page.getByText("Save changes").click();
  await page.getByText("Confirm and submit").click();
  await page.waitForSelector("article h3:has-text('CR-')");
  await page.waitForTimeout(4000);
  await page.getByLabel("Activity").click();
  await page.screenshot({ path: ".cache/ticket.png" });
  console.log(
    "Desktop confirmed",
    await page.locator("article small").first().textContent(),
  );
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
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.innerWidth), 510);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= 510),
    true,
  );
  await page.screenshot({ path: ".cache/narrow.png" });
} finally {
  await app.close();
}
