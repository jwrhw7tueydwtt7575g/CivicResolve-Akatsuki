// Run after the offline desktop build. All requests stay in Playwright.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const browser = await chromium.launch();
const out = ".cache/officer-checks";
mkdirSync(out, { recursive: true });
try {
  for (const role of ["officer", "citizen"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 940 },
      permissions: ["geolocation"],
      geolocation: { latitude: 19.16, longitude: 77.31, accuracy: 12 },
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e);
      console.error(e.message);
    });
    let completion,
      tileRequests = 0,
      failTiles = false;
    const draft = {
      description: "Water supply interruption",
      category: "C004",
      zone: "Nanded",
      urgency: "normal",
      affected: 12,
    };
    const ticket = {
      ...draft,
      ref: "CR-1045",
      chat: "report",
      version: 1,
      state: "IN_PROGRESS",
      deadline: new Date(Date.now() + 3600000).toISOString(),
      location: { lat: 19.16, lon: 77.31, locality: "Station Road" },
    };
    const responses = {
      "intake/sessions/draft/impact": {
        score: 42,
        tier: "moderate",
        source: "rules",
        dimensions: {
          safety: 20,
          congestion: 15,
          population: 50,
          duration_risk: 60,
          recurrence: 40,
        },
        rationale: "Main factor: duration risk.",
        factors: [],
        disclaimer: "Advisory estimate only.",
      },
      "media/scan": {
        ai_generated: false,
        is_authentic: false,
        signals: ["Missing camera metadata"],
        score: 0.35,
        source: "forensics",
        verdict: "uncertain",
        blocked: false,
        warning: false,
      },
      auth: {
        role,
        account: role,
        token: "test",
        dept: "Water",
        zone: "Nanded",
      },
      "intake/sessions":
        role === "citizen"
          ? [{ chat: "draft", version: 1, pack: "pack", draft }]
          : [],
      "officer/queue": [
        ticket,
        {
          ...ticket,
          ref: "CR-1046",
          location: { lat: 19.61, lon: 78.19, locality: "Kinwat" },
          zone: "Kinwat",
          state: "ASSIGNED",
        },
        { ...ticket, ref: "CR-1047", location: null },
        {
          ...ticket,
          ref: "CR-1048",
          state: "CLOSED",
          location: { lat: 19.32, lon: 77.48 },
        },
        { ...ticket, ref: "SECRET", restricted: true },
      ],
      catalog: {
        pack: "pack",
        items: [{ code: "C004", zone: "Nanded", label: "Water" }],
      },
      "regions/Nanded/news": {
        items: [
          {
            id: "a",
            title: "Pipe repair",
            source_kind: "advisory",
            status: "ACTIVE",
            verified: true,
          },
          {
            id: "n",
            title: "Reservoir update",
            source_kind: "local_news",
            source_url: "https://example.org/news",
            source_name: "Bulletin",
            synthetic: true,
          },
        ],
      },
      "regions/Nanded": {
        zone: "Nanded",
        pins: [],
        clusters: [],
        advisories: [],
      },
      "officer/CR-1045/messages": { messages: [], callback_state: "none" },
    };
    await page.route("**/*", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.origin === "https://tiles.example.org") {
        tileRequests++;
        if (failTiles) return route.abort();
        return route.fulfill({
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            "base64",
          ),
        });
      }
      if (url.origin !== "http://localhost") return route.abort();
      const path = url.pathname.slice(1);
      if (!path || path.startsWith("assets/"))
        return route.fulfill({
          path: resolve("apps/desktop/dist", path || "index.html"),
        });
      const key = path.replace(/^api\/v1\//, "");
      if (key.endsWith("/complete")) completion = request.postDataJSON();
      if (key === "events/stream") return route.fulfill({ status: 204 });
      return route.fulfill({ json: responses[key] ?? [] });
    });
    await page.goto("http://localhost");
    await page.locator("form input").first().fill(role);
    await page.locator("input[type=password]").fill("test-password");
    await page.locator("form button.primary").click();
    const shot = (name) => page.screenshot({ path: out + "/" + name + ".png" });
    if (role === "officer") {
      await page.locator(".caseViews.split .mapPoint").first().waitFor();
      await page.locator(".civicMap svg text").first().waitFor();
      assert.equal(await page.getByText(/SECRET/).count(), 0);
      await shot("workspace");
      assert.equal(tileRequests, 0);
      await page.getByRole("button", { name: "Theme" }).click();
      await shot("dark");
      await page.getByRole("button", { name: "Theme" }).click();
      if (process.env.TEST_TILES) {
        await page
          .getByRole("button", { name: "Satellite", exact: true })
          .click();
        await page.getByRole("button", { name: "Hybrid", exact: true }).click();
        await page.locator(".civicMap image").first().waitFor();
        await page.waitForTimeout(300);
        assert.ok(tileRequests > 0);
        assert.match(
          await page.locator(".mapCredit").innerText(),
          /Test imagery/,
        );
        failTiles = true;
        await page
          .getByRole("button", { name: "Zoom in", exact: true })
          .click();
        await page
          .locator(".civicMap image")
          .first()
          .waitFor({ state: "detached" });
        await page
          .getByRole("button", { name: "Reset map", exact: true })
          .click();
      }
      const png = await page.locator(".caseList").screenshot();
      await page.locator('.mapPoint[aria-label^="CR-1045"]').click();
      const drawer = page.getByRole("dialog");
      assert.equal(await drawer.count(), 1);
      await page.locator(".pinPopover").waitFor();
      const waitForSpan = async (size) =>
        page.waitForFunction(
          (span) =>
            document.querySelector(".caseViews > .civicMap > svg")?.viewBox
              .baseVal.width === span,
          size,
        );
      await waitForSpan(3.90625);
      const active = page.locator(
        '.caseViews > .civicMap > .mapPoint[aria-pressed="true"]',
      );
      assert.equal(await active.count(), 1);
      assert.ok(
        await active.evaluate((el) => {
          const bounds = el.parentElement.getBoundingClientRect();
          return (
            Math.abs(el.offsetLeft - bounds.width / 2) < 2 &&
            Math.abs(el.offsetTop - bounds.height / 2) < 2
          );
        }),
      );
      await page
        .getByRole("button", { name: "Reset map", exact: true })
        .click();
      await waitForSpan(1000);
      await page.getByRole("button", { name: "Theme" }).click();
      await page.getByRole("button", { name: "Theme" }).click();
      await waitForSpan(1000);
      await active.click();
      await waitForSpan(3.90625);
      await drawer.locator("input[type=file]").setInputFiles({
        name: "proof.png",
        mimeType: "image/png",
        buffer: png,
      });
      await drawer
        .locator(".completion")
        .getByRole("button", { name: "Use current location", exact: true })
        .click();
      await drawer.getByLabel("Confirm location").check();
      await shot("proof");
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/complete")),
        drawer.getByText("Request citizen confirmation").click(),
      ]);
      assert.equal(completion?.location_source, "gps");
      assert.equal(completion?.accuracy_m, 12);
      assert.ok(completion.photo);
      await page.keyboard.press("Escape");
      await page.locator(".queueRow").filter({ hasText: "CR-1047" }).click();
      await waitForSpan(125);
      assert.equal(await active.count(), 0);
      assert.equal(
        await page.locator('.mapPoint[aria-label^="CR-1047"]').count(),
        0,
      );
      await page.keyboard.press("Escape");
      await page
        .locator(".officerRail button")
        .filter({ hasText: /History/i })
        .click();
      await page.locator(".queueRow").filter({ hasText: "CR-1048" }).click();
      await waitForSpan(3.90625);
      assert.match(await active.getAttribute("aria-label"), /^CR-1048/);
      await page.keyboard.press("Escape");
      await page
        .locator(".officerRail button")
        .filter({ hasText: /^Map$/ })
        .click();
    } else {
      await page.getByText(draft.description, { exact: true }).first().click();
      await page.locator(".intakeSidebar").waitFor();
      assert.equal(
        await page.locator(".intakeSidebar textarea").first().inputValue(),
        draft.description,
      );
      await page.locator(".intakeSidebar .impactMeter").waitFor();
      await shot("intake");
      await page.locator(".newsPreview button").first().click();
      await page.locator("dialog .newsItem.verified").waitFor();
      await shot("news");
      await page.getByRole("button", { name: "Local news" }).click();
      await page
        .getByText("Reservoir update", { exact: true })
        .last()
        .waitFor();
      assert.equal(await page.locator("dialog .newsItem.verified").count(), 0);
      await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    assert.equal(await page.locator(".intakePane").count(), 0);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    );
    await shot(role + "-narrow");
    if (role === "officer") {
      await page.locator(".officerMobileTabs button").nth(1).click();
      await page.locator(".queueRow").filter({ hasText: "CR-1045" }).click();
      await page.waitForFunction(
        () =>
          document.querySelector(".caseViews > .civicMap > svg")?.viewBox
            .baseVal.width === 3.90625,
      );
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= 390),
      );
      await page.keyboard.press("Escape");
    }
    if (role === "citizen") {
      await page.locator(".narrowDraft button").first().click();
      await page.locator("dialog textarea").first().waitFor();
      assert.ok(
        await page
          .locator("dialog[open]")
          .filter({ has: page.locator("textarea") })
          .evaluate((d) => d.scrollWidth <= d.clientWidth),
      );
      await shot("draft-narrow");
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Officer split, geotagged upload, draft, news and 390px layout passed",
  );
} finally {
  await browser.close();
}
