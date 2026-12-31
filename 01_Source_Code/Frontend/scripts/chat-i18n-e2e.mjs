// Click-through verification of the auto-detected multilingual chatbot,
// quick-reply chips, and read-aloud controls in the real Electron renderer.
import { _electron as electron } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";
process.loadEnvFile("../Backend/.env");

const app = await electron.launch({
  args: [
    resolve("apps/desktop"),
    "--user-data-dir=" + resolve(".cache/chat-i18n-e2e-" + Date.now()),
  ],
  chromiumSandbox: true,
  timeout: 30000,
});
const page = await app.firstWindow();
page.setDefaultTimeout(25000);
page.on("dialog", (dialog) => dialog.accept());
const pause = (ms) => page.waitForTimeout(ms);
const cdp = await page.context().newCDPSession(page);
async function viewport(width, height) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    mobile: false,
    deviceScaleFactor: 1,
  });
  await pause(500);
  assert.equal(await page.evaluate(() => window.innerWidth), width);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 0, `horizontal overflow ${overflow}px at ${width}px`);
}
async function clearViewport() {
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await pause(300);
}
async function login(name) {
  await page.locator("form input").first().fill(name);
  await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await page.locator("form button.primary").click();
  await page.waitForSelector("header");
  await pause(1600);
}
async function newChat() {
  const rail = page.locator("aside");
  const btn = rail
    .getByRole("button", { name: /New conversation|नवीन संवाद|नई बातचीत/ })
    .first();
  if (await btn.count()) await btn.click();
  else {
    await page
      .locator("header")
      .getByRole("button", { name: /New/ })
      .first()
      .click();
  }
  await pause(500);
}
async function send(text) {
  const before = await page.locator(".botBubble").count();
  await page.locator("#composer").fill(text);
  await page.locator("button.primary.send").click();
  await page.waitForFunction(
    (n) => document.querySelectorAll(".botBubble").length > n,
    before,
  );
  return page.locator(".botBubble").last();
}
const MR_PROMPTS =
  /प्रकार निवडा|कोणता परिसर|किती तातडीचे|किती लोक प्रभावित|पुष्टी करण्यापूर्वी/;
const EN_PROMPTS =
  /Choose a category|Which area|How urgent|How many people|Check the masked draft/;
const HI_PROMPTS =
  /श्रेणी चुनें|कौन सा इलाका|कितना ज़रूरी|कितने लोग प्रभावित|पुष्टि से पहले/;

try {
  await page.waitForSelector("form");
  await login("citizen");

  // Switch UI to Marathi; bot replies must still auto-detect per message.
  await page.locator('select[aria-label="Language"]').selectOption("mr");
  await pause(500);

  // 1. Marathi message -> Marathi bot reply + speaker + Marathi quick chips.
  let bubble = await send("आमच्या भागात पाणी येत नाही");
  assert.equal(await bubble.getAttribute("data-lang"), "mr");
  assert.match(await bubble.textContent(), MR_PROMPTS);
  await bubble.locator(".speakBtn").click();
  // Capture dispatch without requiring installed OS voice packs on CI.
  await page.evaluate(() => {
    window.spokenLocales = [];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    const synth = window.speechSynthesis;
    synth.getVoices = () =>
      ["mr-IN", "hi-IN", "en-IN"].map((lang) => ({ lang, localService: true }));
    synth.speak = (utterance) => window.spokenLocales.push(utterance.lang);
  });
  await bubble.locator(".speakBtn").click();
  assert.deepEqual(await page.evaluate(() => window.spokenLocales), ["mr-IN"]);
  for (let i = 0; i < 6; i++) {
    const last = page.locator(".botBubble").last();
    const text = (await last.textContent()) || "";
    if (/पुष्टी करण्यापूर्वी|पुष्टि से पहले|Check the masked draft/.test(text)) break;
    const chips = page.locator(".quickChips button");
    await chips.first().waitFor();
    const labels = (await chips.allTextContents()).map((x) => x.trim());
    if (i === 0)
      assert.ok(
        labels.some((l) => /[\u0900-\u097f]/.test(l)),
        `expected Marathi chips, got ${labels.join(" | ")}`,
      );
    const pick =
      labels.find((l) => /नांदेड/.test(l)) ??
      labels.find((l) => /सामान्य/.test(l)) ??
      labels.find((l) => /^2$/.test(l)) ??
      labels[0];
    const before = await page.locator(".botBubble").count();
    await chips.filter({ hasText: pick }).first().click();
    await page.waitForFunction(
      (n) => document.querySelectorAll(".botBubble").length > n,
      before,
    );
  }
  bubble = page.locator(".botBubble").last();
  assert.equal(await bubble.getAttribute("data-lang"), "mr");
  assert.match(await bubble.textContent(), /पुष्टी करण्यापूर्वी/);

  // 2. Auto-speak toggle works (on -> off).
  const speakToggle = page
    .locator("header button[aria-pressed]")
    .filter({ has: page.locator("svg.lucide-volume2, svg") })
    .last();
  const voiceToggle = page.locator(
    'header button[aria-label="उत्तरे आपोआप वाचा"]',
  );
  const toggle = (await voiceToggle.count()) ? voiceToggle : speakToggle;
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");

  // 3. English message while UI stays Marathi -> English reply + English chips.
  await newChat();
  bubble = await send("There is a pothole on the main road in Nanded");
  assert.equal(await bubble.getAttribute("data-lang"), "en");
  assert.match(await bubble.textContent(), EN_PROMPTS);
  await page.waitForFunction(() => window.spokenLocales.includes("en-IN"));
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  const enChips = page.locator(".quickChips button");
  await enChips.first().waitFor();
  const enLabels = (await enChips.allTextContents()).map((x) => x.trim());
  assert.ok(
    enLabels.some((l) =>
      /Nanded|Ardhapur|Potholes|Roads|Choose|Low|Normal|Urgent|people?|^\d+$/i.test(
        l,
      ),
    ),
    `expected English chips, got ${enLabels.join(" | ")}`,
  );

  // 4. Hindi message -> Hindi reply + Hindi chips.
  await newChat();
  bubble = await send("सड़क पर गढ्ढा है");
  assert.equal(await bubble.getAttribute("data-lang"), "hi");
  assert.match(await bubble.textContent(), HI_PROMPTS);
  await bubble.locator(".speakBtn").click();
  assert.equal(await page.evaluate(() => window.spokenLocales.at(-1)), "hi-IN");
  const hiChips = page.locator(".quickChips button");
  await hiChips.first().waitFor();
  const hiLabels = (await hiChips.allTextContents()).map((x) => x.trim());
  assert.ok(hiLabels.some((l) => /[\u0900-\u097f]/.test(l)));

  // 5. Code-mixed message -> Marathi reply.
  await newChat();
  bubble = await send("पाणी problem Nanded madhe");
  assert.equal(await bubble.getAttribute("data-lang"), "mr");
  assert.match(await bubble.textContent(), MR_PROMPTS);

  // 6. Dark + Marathi + narrow 510px layout with zero horizontal overflow.
  await page.getByRole("button", { name: "Theme" }).click();
  await pause(500);
  await viewport(1240, 800);
  await bubble.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await pause(300);
  await page.screenshot({ path: ".cache/chat-i18n-mr-1240.png" });
  await viewport(510, 800);
  await bubble.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await pause(300);
  await page.screenshot({ path: ".cache/chat-i18n-mr-510.png" });
  await clearViewport();

  // Disconnect midway through intake. A chip must edit only its own field.
  const description = page.locator("article textarea").first();
  const original = await description.inputValue();
  await page.context().setOffline(true);
  await page.waitForFunction(
    () => !document.querySelector(".connection")?.textContent.includes("●"),
  );
  await page.locator(".quickChips button").first().click();
  await page
    .locator("article small")
    .filter({ hasText: "Local ·" })
    .first()
    .waitFor();
  assert.equal(await description.inputValue(), original);
  await page.context().setOffline(false);
  console.log("CHAT I18N E2E PASSED");
} finally {
  await app.close();
}
