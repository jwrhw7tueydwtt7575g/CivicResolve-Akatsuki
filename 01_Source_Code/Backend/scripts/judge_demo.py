"""Run the Nanded demo via the ASGI API, isolated DB and real loopback HTTP receiver."""

import asyncio
import json
import os
import secrets
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

import httpx
from sqlalchemy import select

BASE = "http://127.0.0.1:5679"
OUTPUT = Path(".cache/judges")


def configure(folder, monitor=True):
    keys = dict(
        line.split("=", 1)
        for line in (Path(".env.judges").read_text().splitlines() if monitor else [])
        if "=" in line
    )
    # Configure before importing any service. Never read the user DB, call
    # a messaging provider or share the actual stack's login credentials.
    os.environ.update(
        DATABASE_URL=f"sqlite+aiosqlite:///{folder}/demo.db",
        MODE="development",
        JWT_KEY=secrets.token_urlsafe(32),
        VAULT_KEY=secrets.token_urlsafe(32),
        DEMO_PASSWORD=secrets.token_urlsafe(24),
        PYTHON_DOTENV_DISABLED="1",
        DEPT_WEBHOOK_URL=BASE + "/department" if monitor else "",
        NOTIFY_WEBHOOK_URL=BASE + "/notifications" if monitor else "",
        WEBHOOK_SECRET=keys.get("JUDGE_DEPT_SECRET", ""),
        NOTIFY_WEBHOOK_SECRET=keys.get("JUDGE_NOTIFY_SECRET", ""),
        MODEL_VERSION="",
        E5_VERSION="",
        E5_PATH="",
        WHISPER_PATH="",
        URGENCY_MODEL_PATH="",
        CMD_API_KEY="",
        SARVAM_API_KEY="",
        GEMINI_API_KEY="",
        VOICE_PROVIDER="off",
        VISION_PROVIDER="off",
        TELEGRAM_BOT_TOKEN="",
        TWILIO_ACCOUNT_SID="",
        TWILIO_AUTH_TOKEN="",
        SMS_ALERTS_ENABLED="0",
        SMTP_HOST="",
        LANGFUSE_HOST="",
        LANGFUSE_BASE_URL="",
        LANGFUSE_SECRET_KEY="",
        LANGFUSE_PUBLIC_KEY="",
        OCR_SPACE_KEY="",
        NEWS_FEED_ENABLED="0",
        LOCAL_LLM="",
    )


def intent(version):
    return dict(operation=str(uuid4()), version=version, confirm=True)


async def run():
    from services.api.app import actions, notification
    from services.api.app.db import (
        Base,
        Case,
        Event,
        NotificationPreference,
        engine,
        now,
        sessions,
    )
    from services.api.app.importer import activate
    from services.api.app.main import app

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await activate(Path("Datasets"), seed=True)
    from services.api.app.news import seed_demo

    async with sessions.begin() as db:
        await seed_demo(db)
    async with (
        httpx.AsyncClient(base_url=BASE, trust_env=False) as monitor,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1/"
        ) as client,
    ):
        assert (await monitor.get("/health")).raise_for_status().json()["ready"]
        assert (await monitor.post("/department", json={})).status_code == 403

        async def post(path, body):
            response = await client.post(path, json=body)
            response.raise_for_status()
            return response.json()

        async def login(account):
            auth = await post(
                "auth", dict(account=account, password=os.environ["DEMO_PASSWORD"])
            )
            client.headers["authorization"] = "Bearer " + auth["token"]

        async def drain():
            for _ in range(12):
                ids = await actions.reserve()
                if not ids:
                    break
                for key in ids:
                    await actions.execute(key)
            for key in await notification.reserve_notifications():
                await notification.deliver_notification(key)

        async def submit(draft):
            case = await post(
                f"intake/sessions/{draft['chat']}/confirm", intent(draft["version"])
            )
            await drain()
            return case["ref"]

        async def file(category, text):
            chat = (await post("intake/sessions", {}))["chat"]
            d = dict(
                description=text,
                category=category,
                zone="Nanded",
                affected=1,
                urgency="normal",
                version=0,
            )
            draft = (
                (await client.put(f"intake/sessions/{chat}/draft", json=d))
                .raise_for_status()
                .json()
            )
            return await submit(draft)

        await login("citizen")
        # Only this disposable synthetic account is pre-verified. The configured
        # webhook receives the channel label, never the address.
        await client.put(
            "notifications/preferences",
            json=dict(email="demo@example.invalid", email_opt_in=True),
        )
        async with sessions.begin() as db:
            pref = await db.get(NotificationPreference, "citizen")
            pref.email_verified = True

        call = dict(
            owner_account="citizen",
            read_back=True,
            lang="mr",
            zone="Nanded",
            locality="बाजार चौक",
            problem="पाणी येत नाही",
            affected=5,
            urgency="normal",
        )
        draft = await post("helpline/draft", call)
        assert draft["draft"]["category"] == "C004" and draft["draft"]["lang"] == "mr"
        water = await submit(draft)
        await login("water")
        await post(
            f"officer/{water}/messages",
            dict(operation=str(uuid4()), text="A team will inspect the water supply."),
        )
        await drain()
        audit = (
            (await client.get(f"officer/{water}/passport")).raise_for_status().json()
        )
        assert any(row["reason"] == "officer message sent" for row in audit)
        await login("citizen")
        routine = await file("C028", "wrong department")
        done = (await client.get(f"grievances/{routine}")).raise_for_status().json()
        assert done["state"] == "RESOLVED", done["state"]
        operation = intent(done["version"])
        reopened = await post(f"grievances/{routine}/dispute", operation)
        assert reopened["state"] == "REOPENED" and reopened["episode"] == 2
        assert (await post(f"grievances/{routine}/dispute", operation)) == reopened
        await drain()

        protected = await file("C017", "Confidential women safety concern")
        async with sessions.begin() as db:
            case = await db.get(Case, protected, with_for_update=True)
            assert case.restricted
            await actions.escalate_due(db, case, case.deadline + timedelta(hours=73))
        await drain()
        async with sessions() as db:
            recipients = set(
                await db.scalars(
                    select(Event.owner).where(
                        Event.kind == "sla.alert", Event.trace == protected
                    )
                )
            )
            assert recipients == {"safety"}, recipients
        for role in ("water", "admin", "district", "safety"):
            await login(role)
            response = await client.get("officer/queue?live=true")
            assert (protected in response.raise_for_status().text) == (role == "safety")
        assert (await client.get(f"officer/{protected}/passport")).is_success
        records = (await monitor.get("/events")).raise_for_status().json()
        assert not any(r["ref"] == protected[-6:] for r in records)
        for ref, event in (
            (water, "work_order"),
            (water, "officer_message"),
            (routine, "escalation"),
        ):
            assert (
                sum(r["ref"] == ref[-6:] and r["event"] == event for r in records) == 1
            ), event
        report = dict(
            when=now().strftime("%d %b %Y · %H:%M UTC"),
            steps=[
                dict(
                    title="Marathi helpline",
                    result="पाणी येत नाही",
                    detail=f"Simulated read-back in Nanded for 5 people. Water supply received …{water[-6:]}. Officer reply verified.",
                ),
                dict(
                    title="Citizen dispute",
                    result="Resolved → Reopened",
                    detail=f"…{routine[-6:]} · Episode 2. Replaying the dispute produced one supervisor escalation in total.",
                ),
                dict(
                    title="Restricted report",
                    result="Reviewer only",
                    detail="Simulated 73 hours overdue. One scoped reviewer received the alerts. No outbound delivery or public pin.",
                ),
            ],
            audit=[
                {key: r[key] for key in ("at", "actor", "reason", "checksum")}
                for r in audit
            ],
        )
        OUTPUT.mkdir(parents=True, exist_ok=True)
        tmp = OUTPUT / "report.tmp"
        tmp.write_text(json.dumps(report, ensure_ascii=False))
        tmp.replace(OUTPUT / "report.json")
        print(
            f"Verified Marathi intake, {len(audit)} passport entries, dispute and protected escalation. {BASE}/"
        )
    await engine.dispose()


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to keep demo assertions enabled")
    with TemporaryDirectory() as folder:
        configure(folder)
        asyncio.run(run())
