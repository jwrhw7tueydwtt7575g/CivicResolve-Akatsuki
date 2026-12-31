// Click-through verification of the masked two-way case thread and consented
// callback vault in the real Electron renderer against the local Compose stack
// (Datasets pack). Creates fresh synthetic cases through the API, then drives
// citizen/officer/reviewer flows exclusively through the desktop UI.
import { _electron as electron } from "playwright";
import { randomUUID } from "node:crypto";
import { execSync } from "node:child_process";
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
const normalDesc = `Water supply outage thread e2e ${stamp}`;
const restrictedDesc = `Confidential women safety thread e2e ${stamp}`;
const escalationDesc = `Escalation eligibility e2e ${stamp}`;
const main = await createCase("citizen", {
  description: normalDesc,
  category: "C004",
  zone: "Nanded",
});
const restricted = await createCase("citizen", {
  description: restrictedDesc,
  category: "C017",
  zone: "Nanded",
});
const escalationCase = await createCase("citizen", {
  description: escalationDesc,
  category: "C004",
  zone: "Nanded",
});
// Keep this disposable-stack walkthrough repeatable: clear prior test
// escalations (rolling account cap) and simulate an SLA breach so the citizen
// escalation gate becomes eligible in the UI.
execSync(
  `docker compose --project-directory ../Backend -f ../Other_Files/compose.yaml exec -T db psql -U civic -d civic -q -c "delete from case_messages where kind = 'escalation' and ref in (select id from grievances where owner = 'citizen')" -c "update grievances set deadline = now() - interval '1 hour' where id = '${escalationCase.ref}'"`,
  { cwd: process.cwd(), stdio: "pipe" },
);

// Officer queue must include the normal case but hide the restricted one;
// the scoped D017 reviewer queue exposes the restricted case as hidden.
const waterToken = await tokenFor("water");
const waterQueue = (await api("officer/queue", waterToken)).data;
assert.ok(waterQueue.some((r) => r.ref === main.ref && r.hidden === false));
assert.ok(!waterQueue.some((r) => r.ref === restricted.ref));
const safetyToken = await tokenFor("safety");
const safetyQueue = (await api("officer/queue", safetyToken)).data;
const restrictedEntry = safetyQueue.find((r) => r.ref === restricted.ref);
assert.ok(
  restrictedEntry &&
    restrictedEntry.hidden === true &&
    restrictedEntry.restricted === true,
);

const app = await electron.launch({
  args: [
    resolve("apps/desktop"),
    "--user-data-dir=" + resolve(".cache/thread-e2e-" + stamp),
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
  await pause(1800);
}
async function ensureRail() {
  if ((await page.getByRole("button", { name: /· Sign out/ }).count()) === 0) {
    await page.locator("header button[aria-expanded]").first().click();
    await pause(600);
  }
}
async function signOut(account) {
  await ensureRail();
  await page
    .getByRole("button", { name: new RegExp(account + " · Sign out") })
    .click();
  await page.waitForSelector("form");
  await pause(300);
}
async function openCitizenCase(desc, ref) {
  await ensureRail();
  await page.locator("aside button.history", { hasText: desc }).first().click();
  const receipt = page.locator(".content article", { hasText: ref }).first();
  await receipt.waitFor();
  await pause(500);
  const details = receipt.locator("details.caseThread");
  await details.locator("summary").click();
  await details.locator(".threadComposer textarea").waitFor();
  return { receipt, details };
}
async function openStaffCase(ref) {
  const row = page.locator(".caseList .queueRow", { hasText: ref }).first();
  await row.waitFor();
  await row.click();
  await pause(500);
  const card = page.locator(".smartCard").filter({ hasText: ref }).first();
  await card.waitFor();
  const details = card.locator("details.caseThread");
  await details.locator("summary").click();
  await details.locator(".threadComposer textarea").waitFor();
  return { card, details };
}

try {
  await page.waitForSelector("form");

  // 1. Citizen opens the fresh case thread, sends a PII-laden message.
  await login("citizen");
  const citizenView = await openCitizenCase(normalDesc, main.ref);
  await citizenView.details
    .locator(".threadComposer textarea")
    .fill(
      "My phone is 9876543210 and email a@example.org; please update me on this water outage.",
    );
  await citizenView.details
    .getByRole("button", { name: "Send message" })
    .click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some(
      (x) =>
        (x.textContent || "").includes("My phone is [PHONE_1]") &&
        (x.textContent || "").includes("[EMAIL_1]"),
    ),
  );
  const citizenMsgs = (
    await citizenView.details.locator(".threadMsg").allTextContents()
  ).join(" ");
  assert.ok(!citizenMsgs.includes("9876543210"));
  assert.ok(!citizenMsgs.includes("a@example.org"));
  assert.match(citizenMsgs, /Simulated notification \(mock_notify\)/);
  assert.match(citizenMsgs, /Audit recorded/);

  // Quota indicator, live cooldown countdown, disabled send/escalate hints.
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".quotaNote")].some((x) =>
      (x.textContent || "").includes("2 replies left until officer responds"),
    ),
  );
  await citizenView.details
    .locator(".threadComposer textarea")
    .fill("Second message during the cooldown window");
  await page.waitForFunction(() => {
    const notes = [...document.querySelectorAll(".quotaNote")]
      .map((x) => x.textContent || "")
      .join(" ");
    const btn = [...document.querySelectorAll(".threadComposer button")].find(
      (x) => /Send message/.test(x.textContent || ""),
    );
    return /Wait \d+s…/.test(notes) && !!btn && btn.disabled;
  });
  const quotaText = (
    await citizenView.details.locator(".quotaNote").allTextContents()
  ).join(" ");
  assert.match(quotaText, /2 replies left until officer responds/);
  assert.match(quotaText, /4\/5 this hour/);
  assert.match(quotaText, /Wait \d+s…/);
  const escalateBefore = await citizenView.details
    .locator(".escalateBox")
    .textContent();
  assert.match(
    escalateBefore,
    /Available after SLA breach or 24h without response/,
  );
  assert.equal(
    await citizenView.details
      .getByRole("button", { name: "Escalate to department head" })
      .isDisabled(),
    true,
  );
  await citizenView.details.locator(".threadComposer textarea").fill("");

  // 2. Officer replies with masked PII and requests a consented callback.
  await signOut("citizen");
  await login("water");
  const officerView = await openStaffCase(main.ref);
  const threadText = await officerView.details
    .locator(".threadMsg")
    .allTextContents();
  assert.ok(
    threadText.some((t) => t.includes("[PHONE_1]") && t.includes("[EMAIL_1]")),
  );
  await officerView.details
    .locator(".threadComposer textarea")
    .fill(
      "Officer here: call 9123456780 or email officer@example.org about the inspection. My name is Suresh Patil",
    );
  await officerView.details
    .getByRole("button", { name: "Send message" })
    .click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some(
      (x) =>
        (x.textContent || "").includes("Officer here") &&
        (x.textContent || "").includes("[PHONE_1]"),
    ),
  );
  const officerMsgs = (
    await officerView.details.locator(".threadMsg").allTextContents()
  ).join(" ");
  assert.ok(!officerMsgs.includes("9123456780"));
  assert.ok(!officerMsgs.includes("officer@example.org"));
  assert.ok(!officerMsgs.includes("Suresh"));
  assert.ok(!officerMsgs.includes("Patil"));
  await officerView.details
    .locator(".callbackBox input")
    .fill("Please share a callback contact for the inspection");
  await officerView.details
    .getByRole("button", { name: "Request callback" })
    .click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some((x) =>
      (x.textContent || "").includes("Please share a callback contact"),
    ),
  );

  // 3. Citizen sees masked officer reply and explicitly consents/share contact.
  await signOut("water");
  await login("citizen");
  const citizenShared = await openCitizenCase(normalDesc, main.ref);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some((x) =>
      (x.textContent || "").includes("Officer here"),
    ),
  );
  const seen = (
    await citizenShared.details.locator(".threadMsg").allTextContents()
  ).join(" ");
  assert.match(seen, /Officer here: call \[PHONE_1\]/);
  assert.ok(!seen.includes("9123456780"));
  assert.ok(!seen.includes("officer@example.org"));
  assert.ok(!seen.includes("Suresh"));
  assert.match(
    await citizenShared.details.locator(".callbackBox h4").textContent(),
    /Share contact for this case/,
  );
  const consentBox = citizenShared.details.locator(
    '.callbackBox input[type="checkbox"]',
  );
  assert.equal(await consentBox.isChecked(), false);
  await citizenShared.details
    .locator(".callbackBox input:not([type=checkbox])")
    .fill("+91 98765 43210");
  await consentBox.check();
  await citizenShared.details
    .getByRole("button", { name: "Share contact for this case" })
    .click();
  await citizenShared.details
    .getByRole("button", { name: "Revoke contact" })
    .waitFor();
  const sharedBox = await citizenShared.details
    .locator(".callbackBox")
    .textContent();
  assert.match(sharedBox, /Encrypted callback contact shared/);
  assert.match(sharedBox, /7-day encrypted expiry/);
  assert.match(
    (await citizenShared.details.locator(".threadMsg").allTextContents()).join(
      " ",
    ),
    /Citizen shared encrypted callback contact/,
  );

  // Screenshots at 1240x800 and 510px narrow width with zero overflow.
  await viewport(1240, 800);
  await page.screenshot({ path: ".cache/thread-citizen-1240.png" });
  await viewport(510, 800);
  await page.screenshot({ path: ".cache/thread-citizen-510.png" });
  await clearViewport();

  // 4. Officer views the consented contact (dialog confirms audit logging).
  await signOut("citizen");
  await login("water");
  const officerRead = await openStaffCase(main.ref);
  await officerRead.details
    .getByRole("button", { name: "View consented contact" })
    .waitFor();
  await officerRead.details
    .getByRole("button", { name: "View consented contact" })
    .click();
  const confirmDialog = page
    .locator("dialog.caseDrawer")
    .filter({ hasText: "View consented contact" });
  await confirmDialog.waitFor();
  await confirmDialog
    .getByRole("button", { name: "View consented contact" })
    .click();
  await officerRead.details.locator(".callbackReveal").waitFor();
  const reveal = await officerRead.details
    .locator(".callbackReveal")
    .textContent();
  assert.match(reveal, /\+91 98765 43210/);
  assert.match(reveal, /Verified consent/);
  assert.match(reveal, /Access is audit-logged/);
  await viewport(1240, 800);
  await page.screenshot({ path: ".cache/thread-officer-contact-1240.png" });
  await clearViewport();

  // 5. Citizen revokes the contact; officer access becomes 404 / hidden.
  await signOut("water");
  await login("citizen");
  const citizenRevoke = await openCitizenCase(normalDesc, main.ref);
  await citizenRevoke.details
    .getByRole("button", { name: "Revoke contact" })
    .click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some((x) =>
      (x.textContent || "").includes(
        "Citizen revoked shared callback contact.",
      ),
    ),
  );
  assert.equal(
    await citizenRevoke.details
      .getByRole("button", { name: "Revoke contact" })
      .count(),
    0,
  );
  assert.equal(await citizenRevoke.details.locator(".callbackBox").count(), 0);
  await page.screenshot({ path: ".cache/thread-citizen-revoked.png" });

  await signOut("citizen");
  await login("water");
  const officerAfter = await openStaffCase(main.ref);
  assert.equal(
    await officerAfter.details
      .getByRole("button", { name: "View consented contact" })
      .count(),
    0,
  );
  assert.equal(
    await officerAfter.details.locator(".callbackReveal").count(),
    0,
  );
  const contactAfter = await fetch(
    `${apiBase}/officer/${main.ref}/callback-contact`,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + (await tokenFor("water")),
        "Content-Type": "application/json",
      },
      body: "{}",
    },
  );
  assert.equal(contactAfter.status, 404);

  // 6. Restricted C017 case shows anonymous-only notice before opening and
  // has no callback controls for the scoped reviewer.
  await signOut("water");
  await login("safety");
  const restrictedView = await openStaffCase(restricted.ref);
  const protectedNotice = await restrictedView.card
    .locator(".anonymousNote")
    .first()
    .textContent();
  assert.match(protectedNotice, /Anonymous masked thread only/);
  const restrictedDetails = restrictedView.details;
  await pause(700);
  assert.equal(await restrictedDetails.locator(".callbackBox").count(), 0);
  assert.equal(
    await restrictedDetails
      .getByRole("button", { name: "Request callback" })
      .count(),
    0,
  );
  await restrictedDetails
    .locator(".threadComposer textarea")
    .fill("Protected reviewer masked reply 9555500001");
  await restrictedDetails.getByRole("button", { name: "Send message" }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some(
      (x) =>
        (x.textContent || "").includes("Protected reviewer masked reply") &&
        (x.textContent || "").includes("[PHONE_1]"),
    ),
  );
  const restrictedMsgs = (
    await restrictedDetails.locator(".threadMsg").allTextContents()
  ).join(" ");
  assert.ok(!restrictedMsgs.includes("9555500001"));
  await viewport(1240, 800);
  await page.screenshot({ path: ".cache/thread-restricted-reviewer-1240.png" });
  await clearViewport();

  // 7. Overdue case enables the supervisor escalation gate; Marathi labels and
  // 510px narrow layout remain overflow-free.
  await signOut("safety");
  await login("citizen");
  const escalateView = await openCitizenCase(
    escalationDesc,
    escalationCase.ref,
  );
  await page.waitForFunction(() => {
    const btn = [...document.querySelectorAll(".escalateBox button")].find(
      (x) => (x.textContent || "").includes("Escalate to department head"),
    );
    return !!btn && !btn.disabled;
  });
  const escalateBtn = escalateView.details.getByRole("button", {
    name: "Escalate to department head",
  });
  assert.equal(await escalateBtn.isEnabled(), true);
  await escalateBtn.click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".threadMsg")].some((x) =>
      (x.textContent || "").includes(
        "Citizen requested escalation for this case.",
      ),
    ),
  );
  await page.waitForFunction(() => {
    const btn = [...document.querySelectorAll(".escalateBox button")].find(
      (x) => (x.textContent || "").includes("Escalate to department head"),
    );
    return !!btn && btn.disabled;
  });
  assert.match(
    await escalateView.details.locator(".escalateBox").textContent(),
    /Escalation cooldown active/,
  );
  await page.locator('select[aria-label="Language"]').selectOption("mr");
  await pause(500);
  assert.match(
    await escalateView.details.locator("summary").textContent(),
    /अधिकाऱ्याला संदेश/,
  );
  const marathiThread = await escalateView.details.textContent();
  assert.match(marathiThread, /विभागप्रमुखांकडे वाढ करा/);
  assert.match(marathiThread, /वाढीचा कूलडाउन सुरू आहे/);
  assert.match(marathiThread, /अधिकाऱ्याच्या उत्तरापर्यंत शिल्लक उत्तरे/);
  assert.match(marathiThread, /या तासात/);
  await viewport(510, 800);
  await page.screenshot({ path: ".cache/thread-mr-510.png" });
  await clearViewport();
  await page.locator('select[aria-label="Language"]').selectOption("en");
  await pause(300);

  console.log("THREAD E2E PASSED");
} finally {
  await app.close();
}
