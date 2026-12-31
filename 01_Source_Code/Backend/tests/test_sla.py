from datetime import timedelta

from sqlalchemy import select
from test_api import client as client
from test_api import create, drain, intent, login
from test_participation import photo

from services.api.app.actions import scan
from services.api.app.db import Case, Event, now, sessions
from services.api.app.sla import STEPS


async def age(ref, hours):
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.deadline = now() - timedelta(hours=hours)
        return case.deadline


async def item(client, account, ref):
    await login(client, account)
    rows = (await client.get("officer/queue")).json()
    return next((r for r in rows if r["ref"] == ref), None)


async def test_escalation_ladder(client):
    ref = (await create(client, "water", "Central", "Burst main near school"))["ref"]
    await drain()
    path = "officer/" + ref
    case = "grievances/" + ref
    row = await item(client, "officer", ref)
    v = (await client.post(path + "/review", json=intent(row["version"]))).json()[
        "version"
    ]
    deadline = await age(ref, -5)
    await scan()
    await login(client)
    assert not (await client.get(case)).json()["sla"]
    for step, offset in STEPS.items():
        await scan(deadline + timedelta(hours=offset))
        await scan(deadline + timedelta(hours=offset))
        assert (await client.get(case)).json()["sla"]["step"] == step
    data = (await client.get(case)).json()
    assert [a["kind"] for a in data["actions"] if a["kind"] in STEPS] == list(STEPS)
    assert data["deadline"] == deadline.isoformat()
    assert data["state"] == "IN_PROGRESS"
    assert await item(client, "water_head", ref) is None
    for name in ["utilities_head", "district"]:
        ticket = await item(client, name, ref)
        assert (
            ticket["oversight"] and "description" not in ticket and "chat" not in ticket
        )
        assert (await client.get(path + "/passport")).status_code == 403
        assert (await client.post(path + "/review", json=intent(v))).status_code == 403
    async with sessions() as db:
        events = await db.scalars(
            select(Event)
            .where(Event.kind == "sla.alert", Event.trace == ref)
            .order_by(Event.seq)
        )
        assert [e.owner for e in events] == [
            "officer",
            "supervisor",
            "utilities_head",
            "district",
            "district",
        ]
    await login(client, "officer")

    async def finish(version):
        return await client.post(
            path + "/complete", json=dict(**intent(version), photo=photo("yellow"))
        )

    assert (await finish(v)).status_code == 409
    plan = dict(
        **intent(v),
        reason="materials",
        step="mandatory_review",
        target=(now() + timedelta(hours=6)).isoformat(),
    )
    for invalid, code in [
        ({"reason": "private free text"}, 422),
        ({"target": now().isoformat()}, 422),
        ({"step": "breach"}, 409),
    ]:
        assert (
            await client.post(path + "/delay", json=plan | invalid)
        ).status_code == code
    v = (await client.post(path + "/delay", json=plan)).json()["version"]
    assert (await client.post(path + "/delay", json=plan)).json()["version"] == v
    assert (
        await client.post(path + "/delay", json=plan | intent(plan["version"]))
    ).status_code == 409
    assert (await finish(v)).status_code == 409
    review = path + "/administrative-review"
    assert (await client.post(review, json=intent(v))).status_code == 403
    await login(client, "district")
    v = (await client.post(review, json=intent(v))).json()["version"]
    await login(client, "officer")
    response = (await finish(v)).json()
    assert response["state"] == "RESOLVED"
    assert await item(client, "district", ref) is None
    await login(client)
    timeline = (await client.get("public/timeline/" + ref)).json()
    assert "Administrative review recorded" in [a["stage"] for a in timeline]
    assert "materials" not in str(timeline)
    assert (
        next(a for a in timeline if a["stage"] == "Revised completion estimate")[
            "target"
        ]
        == plan["target"]
    )
    await client.post(case + "/dispute", json=intent(response["version"]))
    fresh = (await client.get(case)).json()
    assert fresh["episode"] == 2 and not fresh["sla"]
    assert await item(client, "district", ref) is None


async def test_protected_catchup(client):
    ref = (await create(client, "harassment", "Central", "Threat"))["ref"]
    await age(ref, 73)
    await scan()
    assert (await client.get("public/timeline/" + ref)).status_code == 404
    assert await item(client, "district", ref) is None
    row = await item(client, "reviewer", ref)
    assert row["sla"]["recipient"] == "reviewer"
    async with sessions() as db:
        events = list(
            await db.scalars(
                select(Event)
                .where(Event.kind == "sla.alert", Event.trace == ref)
                .order_by(Event.seq)
            )
        )
        assert len(events) == 4 and {e.owner for e in events} == {"reviewer"}
    path = "officer/" + ref
    plan = dict(
        **intent(row["version"]),
        step="mandatory_review",
        reason="inspection",
        target=(now() + timedelta(hours=1)).isoformat(),
    )
    v = (await client.post(path + "/delay", json=plan)).json()["version"]
    assert (
        await client.post(path + "/administrative-review", json=intent(v))
    ).status_code == 200


async def test_worker_overdue_before_scan(client):
    ref = (await create(client, "receipt", "Central", "digital receipt"))["ref"]
    await age(ref, 49)
    await drain()
    row = (await client.get("grievances/" + ref)).json()
    assert row["state"] == "HUMAN_REVIEW"
    assert row["sla"]["step"] == "district_escalation"


async def test_expired_plan_requires_fresh_review(client, monkeypatch):
    ref = (await create(client, "water", "Central", "Low pressure on western road"))[
        "ref"
    ]
    await drain()
    await age(ref, 74)
    await scan()
    ticket = await item(client, "officer", ref)
    path = "officer/" + ref
    plan = dict(
        **intent(ticket["version"]),
        step="mandatory_review",
        reason="weather",
        target=(now() + timedelta(hours=1)).isoformat(),
    )
    v = (await client.post(path + "/delay", json=plan)).json()["version"]
    await login(client, "district")
    approval = intent(v)
    for _ in range(2):
        assert (
            await client.post(path + "/administrative-review", json=approval)
        ).status_code == 200
    assert not (await item(client, "district", ref))["sla"]["needs_review"]
    monkeypatch.setattr("services.api.app.sla.now", lambda: now() + timedelta(hours=2))
    expired = (await item(client, "district", ref))["sla"]
    assert expired["needs_update"] and expired["needs_review"]


async def test_chat_and_telegram_deadline_notice(client):
    from sqlalchemy import func

    from services.api.app.db import TelegramLink
    from services.api.app.telegram import next_notice

    ref = (await create(client, "water", "Central", "Power outage at pump"))["ref"]
    private = (await create(client, "harassment", "Central", "Threat"))["ref"]
    await age(ref, 49)
    await age(private, 74)
    async with sessions() as db:
        cursor = await db.scalar(select(func.max(Event.seq)))
    await scan()
    async with sessions() as db:
        link = TelegramLink(owner="citizen", cursor=cursor, lang="hi")
        notices = []
        while link.cursor < await db.scalar(select(func.max(Event.seq))):
            before = link.cursor
            text = await next_notice(db, link)
            if text:
                notices.append(text)
            if before == link.cursor:
                break
    assert private not in str(notices)
    assert any(ref in msg and "जिला प्रशासन" in msg for msg in notices)
    chat = (await client.post("intake/sessions")).json()["chat"]
    response = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=f"status of {ref}", version=0),
    )
    assert response.status_code == 200
    async with sessions() as db:
        event = await db.scalar(
            select(Event).where(Event.chat == chat, Event.kind == "message.delta")
        )
        assert "District administration" in event.payload["text"]
