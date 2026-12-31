// Drive the actual Electron renderer against the local synthetic participant pack.
import { _electron as electron } from "playwright";
import { resolve } from "node:path";
process.loadEnvFile("../Backend/.env");
const started = Date.now();
const app = await electron.launch({
  args: [resolve("apps/desktop"), "--user-data-dir=" + resolve(".cache/demo")],
  chromiumSandbox: true,
  recordVideo: { dir: ".cache/video", size: { width: 1240, height: 800 } },
  timeout: 20000,
});
const page = await app.firstWindow();
page.setDefaultTimeout(22000);
const movie = page.video();
const pause = (ms) => page.waitForTimeout(ms);
const click = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
async function caption(text) {
  console.log(text, Math.floor((Date.now() - started) / 1000));
  await page.evaluate((text) => {
    let bar = document.querySelector("#caption");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "caption";
      document.body.append(bar);
      bar.style.cssText =
        "position:fixed;bottom:0;left:0;right:0;background:#0d393a;color:white;font:16px system-ui;padding:12px 22px;z-index:99;text-align:center";
      const css = document.createElement("style");
      css.textContent = ".shell{height:calc(100dvh - 48px)!important}";
      document.head.append(css);
    }
    bar.textContent = text;
  }, text);
}
async function login(name) {
  await page.locator("form input").first().fill(name);
  await page.fill("input[type=password]", process.env.DEMO_PASSWORD);
  await page.locator("form button.primary").click();
  await page.waitForSelector("header");
  await pause(2000);
}
async function write(text) {
  await page.fill("#composer", text);
  await pause(2100);
  await page.press("#composer", "Enter");
  await page.waitForSelector("article select");
  await pause(2500);
}
async function submit(zone, n) {
  await page.locator("article select").nth(1).selectOption(zone);
  await page.locator("article select").nth(2).selectOption("normal");
  await page.locator("article input").fill(String(n));
  await pause(1300);
  await click("Save changes");
  await page.getByText("Confirm and submit").waitFor();
  await pause(1700);
  await click("Confirm and submit");
}
try {
  await page.waitForSelector("form");
  await caption(
    "CivicResolve    /    Nanded     •     HackFusion synthetic data     •     Local mock services",
  );
  await pause(3500);
  await login("citizen");
  await caption(
    "1    /    A citizen reports a routing error. Nothing is filed until the draft is confirmed.",
  );
  await pause(2600);
  await write("Complaint routed to wrong department");
  await submit(process.env.DEMO_ZONE || "Kinwat", 1);
  await page.waitForSelector("article h3:has-text('CR-')");
  await click("Activity");
  await caption(
    "Read-only checks run in parallel. The policy gate waits for the results.",
  );
  await pause(4500);
  await caption(
    "The mock acknowledgement is only a receipt. A separate worker verifies the routing entry.",
  );
  await page.waitForSelector("article small:has-text('RESOLVED')");
  await pause(4000);
  await page
    .getByText(/verified_mock_completion/)
    .first()
    .click();
  await pause(3500);
  await caption(
    "The citizen can dispute this simulated outcome. The original reference stays with the case.",
  );
  page.once("dialog", (d) => d.accept());
  await click("Dispute");
  await page.waitForSelector("article small:has-text('REOPENED')");
  await pause(4500);
  await click("Activity");
  await click("New conversation");
  await caption(
    "2    /    A sensitive report is masked and reserved for an authorized reviewer.",
  );
  await write("Harassment concern. Contact demo@example.invalid");
  await submit("Nanded", 1);
  await page.waitForSelector("article small:has-text('HUMAN_REVIEW')");
  await pause(5200);
  await click("New conversation");
  await caption(
    "3    /    The renderer loses connectivity. A Marathi draft stays on this device.",
  );
  await page.context().setOffline(true);
  await page.locator("header").getByText("No connection").waitFor();
  await pause(1500);
  await write("आमच्या भागात पाणी येत नाही");
  await submit("Nanded", 5);
  await caption(
    "Waiting to sync    /    This local identifier is not a grievance reference.",
  );
  await page
    .getByText(/Waiting to sync/)
    .first()
    .waitFor();
  await pause(5000);
  await page.context().setOffline(false);
  await caption(
    "Connectivity restored. One server receipt replaces the pending intent.",
  );
  await page.waitForSelector("article h3:has-text('CR-')");
  await pause(5500);
  await caption(
    "A matching water report already exists. The new case keeps its own reference.",
  );
  await click("Activity");
  await pause(5200);
  await click("Activity");
  await click("citizen · Sign out");
  await caption(
    "4    /    A water officer checks the duplicate suggestion within the Nanded queue.",
  );
  await login("water");
  await page
    .getByText(/Confirm group/)
    .first()
    .waitFor();
  await pause(4500);
  await page.getByText("Evidence & trace").last().click();
  await pause(5200);
  await caption(
    "A person confirms the link. The cases retain independent timelines.",
  );
  await page
    .getByText(/Confirm group/)
    .last()
    .click();
  await pause(4800);
  await click("water · Sign out");
  await caption(
    "Only the authorized safety reviewer sees the restricted report in this queue.",
  );
  await login("safety");
  await page
    .getByText(/HUMAN_REVIEW/)
    .first()
    .waitFor();
  await pause(5500);
  await caption(
    "CivicResolve    /    Local demo complete    •    No external notifications or physical repairs",
  );
  await pause(Math.max(4000, 124000 - (Date.now() - started)));
} finally {
  await app.close();
  console.log("Recording", await movie?.path());
}
