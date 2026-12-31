// Run after npm run build -w desktop. The API only uses disposable test data.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
// Add --policy with local snapshots to exercise V1 through V4.
const policy = process.argv.includes("--policy");
const server = spawn(
  "../Backend/.venv/bin/python",
  [
    "-u",
    "-c",
    `
import conftest
import asyncio, socket, uvicorn
from fastapi.staticfiles import StaticFiles
from test_api import AsyncClient, ASGITransport, app, engine, Base, activate
from test_community import repaired, image
async def seed():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    from pathlib import Path
    import os
    if os.getenv("POLICY_LAB")=="1":
        from services.api.app.seed_community import seed as repairs
        await activate(Path("Datasets"),seed=True,preserve_policy=True)
        await repairs()
    else:
        await activate(seed=True)
        async with AsyncClient(transport=ASGITransport(app=app),base_url="http://test/api/v1/") as client:
            await repaired(client)
    await engine.dispose()
asyncio.run(seed())
app.mount("/app",StaticFiles(directory="../Frontend/apps/desktop/dist",html=True))
sock=socket.socket()
sock.bind(("127.0.0.1",0))
print("PORT",sock.getsockname()[1],image())
uvicorn.run(app,fd=sock.fileno(),log_level="error")
`,
  ],
  {
    cwd: "../Backend",
    env: {
      ...process.env,
      POLICY_LAB: policy ? "1" : "0",
      PYTHONPATH: ".:tests",
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let browser;
try {
  const lines = createInterface({ input: server.stdout });
  let port, photo;
  for await (const line of lines) {
    if (line.startsWith("PORT ")) {
      [, port, photo] = line.split(" ");
      break;
    }
  }
  assert(port);
  await mkdir(".cache", { recursive: true });
  browser = await chromium.launch();
  async function login(account, width = 1100) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(10000);
    await page.goto("http://127.0.0.1:" + port + "/app/");
    await page.locator("form input").first().fill(account);
    await page.fill("input[type=password]", "test");
    await page.locator("form button.primary").click();
    await page.waitForSelector("header");
    return page;
  }
  const button = (ctx, name) => ctx.getByRole("button", { name, exact: true });
  const owner = await login(policy ? "second" : "citizen");
  await owner.locator(".civicCoin").click();
  await owner.getByText(/Only repairs reported by other citizens/).waitFor();
  assert.equal(await button(owner, "Verify work / Flag incomplete").count(), 0);
  await owner.close();
  const citizen = await login(policy ? "citizen" : "second", 1350);
  const coin = citizen.locator(".civicCoin");
  await coin.hover();
  await citizen
    .getByRole("tooltip")
    .getByText(/Earn 20/)
    .waitFor();
  await button(citizen, "Civic Champions · 0 Points").click();
  const panel = citizen.locator("dialog[open]");
  const repair = policy
    ? panel.locator("section").filter({ hasText: "Market gate" })
    : panel;
  await button(repair, "Verify work / Flag incomplete").click();
  await panel
    .locator("textarea")
    .fill("Valve still leaking after repair under the bridge");
  await panel.locator("input[type=file]").setInputFiles({
    buffer: Buffer.from(photo, "base64"),
    name: "proof.png",
    mimeType: "image/png",
  });
  await panel.locator(".scanBadge").waitFor();
  assert(await button(panel, "Submit for verification").isDisabled());
  await panel.getByRole("checkbox").check();
  await button(panel, "Submit for verification").click();
  await panel.getByText("Submitted for review", { exact: false }).waitFor();
  await citizen.screenshot({ path: ".cache/community-report.png" });
  const api = "http://127.0.0.1:" + port + "/api/v1/";
  const token = policy
    ? (
        await (
          await fetch(api + "auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ account: "admin", password: "test" }),
          })
        ).json()
      ).token
    : "";
  const headers = {
    "Content-Type": "application/json",
    authorization: "Bearer " + token,
  };
  async function change(version) {
    const { pack } = await (await fetch(api + "packs", { headers })).json();
    const res = await fetch(api + "packs/activate", {
      method: "POST",
      headers,
      body: JSON.stringify({ expected_pack: pack, version }),
    });
    assert.equal((await res.json()).status, "active");
  }
  if (policy) await change("V2");
  const reviewer = await login(policy ? "supervisor_d022" : "supervisor");
  await reviewer
    .locator(".officerRail")
    .getByRole("button", { name: "Insights" })
    .click();
  await button(reviewer, "Verify repair reports").click();
  const review = reviewer.locator("dialog[open]");
  await button(review, "Verify repair reports").click();
  await review.locator(".scanBadge").waitFor();
  await review.getByText("Valve still leaking", { exact: false }).waitFor();
  assert(await button(review, "Confirm defect and reopen").isDisabled());
  await review.getByRole("checkbox").check();
  await button(review, "Confirm defect and reopen").click();
  await review.getByText("Verified · Case reopened").waitFor();

  await button(panel, "Join local ranking").click();
  await citizen
    .locator('.civicCoin[aria-label="Civic Champions · 20 Points"]')
    .waitFor();
  await button(panel, "Leave local ranking").waitFor();
  await panel.getByText(/Enrolled in local ranking/).waitFor();
  if (policy) await change("V3");
  const leader = await login(policy ? "nanded_leader" : "central_leader", 390);
  await button(leader, "Record local recognition").click();
  await leader
    .getByText("Local recognition recorded", { exact: false })
    .first()
    .waitFor();
  assert.equal(
    await leader.getByText("Valve still leaking", { exact: false }).count(),
    0,
  );
  await leader.screenshot({ path: ".cache/community-leader.png" });

  await panel
    .getByText("Local recognition recorded", { exact: false })
    .waitFor();
  if (policy) {
    await change("V4");
    await button(panel, "Refresh").click();
    await panel.getByText(/Active policy · V4/).waitFor();
    await panel
      .getByText(/Earlier repair · Reviewed under V4/)
      .first()
      .waitFor();
    await panel.getByText(/Enrolled in local ranking/).waitFor();
  }
  await panel.getByText("Points · 20").waitFor();
  await citizen.screenshot({
    path: policy ? ".cache/community-v4.png" : ".cache/community-award.png",
  });
  console.log(
    "Citizen check, supervisor verification, points and local recognition passed.",
  );
} finally {
  server.kill();
  await browser?.close();
}
