from uuid import uuid4

from test_api import client as client  # noqa: F401
from test_api import create, intent, login

from services.api.app.db import Case, sessions


async def test_admin_queue_is_cross_department_and_excludes_protected(client):
    await login(client)
    central = await create(
        client, "water", "Central", "Burst water pipe near bus stand"
    )
    north = await create(client, "other", "North", "Street drain blocked near market")
    sensitive = await create(
        client, "harassment", "Central", "Threat received at the water office"
    )
    hidden = await create(client, "anonymous", "North", "anonymous complaint")

    await login(client, "admin")
    queue = await client.get("officer/queue")
    assert queue.status_code == 200, queue.text
    rows = {row["ref"]: row for row in queue.json()}
    assert {central["ref"], north["ref"]} <= set(rows)
    assert sensitive["ref"] not in rows and hidden["ref"] not in rows
    assert rows[central["ref"]]["department"] == "utilities"
    assert rows[north["ref"]]["department"] == "care"
    assert not any(row.get("unmask") for row in rows.values())

    # Admin can open and move a public case outside any officer's zone.
    path = "officer/" + north["ref"]
    assert (await client.get(path + "/messages")).status_code == 200
    moved = await client.post(
        path + "/review", json=intent(rows[north["ref"]]["version"])
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["state"] == "IN_PROGRESS"
    message = await client.post(
        path + "/messages",
        json=dict(text="Admin operations checking this case", operation=str(uuid4())),
    )
    assert message.status_code == 200, message.text
    assert message.json()["sender"] == "admin"
    assert "Admin operations checking this case" in message.json()["body"]

    # Restricted cases stay scoped to the reviewer who owns that department+zone.
    assert (
        await client.get("officer/" + sensitive["ref"] + "/messages")
    ).status_code == 403
    assert (
        await client.get("officer/" + hidden["ref"] + "/messages")
    ).status_code == 403

    # Officer scoping is unchanged.
    await login(client, "officer")
    officer_rows = {row["ref"] for row in (await client.get("officer/queue")).json()}
    assert central["ref"] in officer_rows
    assert north["ref"] not in officer_rows


async def test_admin_overview_counts_and_staff_directory(client):
    await login(client)
    public = await create(client, "water", "Central", "No water pressure in lane")
    north = await create(client, "other", "North", "Broken footpath near school")
    restricted = await create(
        client, "harassment", "Central", "Threat at the collection counter"
    )

    await login(client, "officer")
    assert (await client.get("admin/overview")).status_code == 403
    await login(client, "citizen")
    assert (await client.get("admin/overview")).status_code == 403

    await login(client, "admin")
    response = await client.get("admin/overview")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["pack"]
    assert data["totals"]["cases"] >= 2
    assert data["totals"]["open"] >= 2
    assert data["totals"]["restricted_total"] >= 1
    assert data["totals"]["restricted_open"] >= 1
    assert data["by_department"]["utilities"] >= 1
    assert data["by_department"]["care"] >= 1
    assert {"Central", "North"} <= set(data["zones"])
    assert {
        "water",
        "lead",
        "water_head",
        "admin",
        "nanded_leader",
    } <= {person["account"] for person in data["staff"]}
    assert all(
        set(person) == {"account", "role", "dept", "zone", "open_cases", "active"}
        for person in data["staff"]
    )
    # Restricted case identifiers and raw descriptions never appear in aggregates.
    text = response.text
    assert restricted["ref"] not in text
    assert "Threat at the collection counter" not in text
    assert public["ref"] not in text and north["ref"] not in text


async def test_queue_tolerates_demo_cases_without_confidence(client):
    await login(client)
    created = await create(client, "water", "Central", "Synthetic demo case")
    async with sessions.begin() as db:
        case = await db.get(Case, created["ref"])
        case.details = {
            key: value for key, value in case.details.items() if key != "confidence"
        }
        case.details["channel"] = "demo_seed"
    await login(client, "admin")
    response = await client.get("officer/queue")
    assert response.status_code == 200, response.text
    row = next(r for r in response.json() if r["ref"] == created["ref"])
    assert row["confidence"] == 0
    assert row["description"] == "Synthetic demo case"
    assert row["department"] == "utilities"


async def test_transfer_moves_the_scoped_queue_and_keeps_sla(client):
    from sqlalchemy import select

    from services.api.app.actions import execute
    from services.api.app.db import Audit, Event, Outbox, utc

    row = await create(
        client, "water", "Central", "Street repairs needed by the school"
    )
    ref = row["ref"]
    path = f"admin/cases/{ref}/transfer"
    move = dict(**intent(), category="other", department="care")
    for account in ("citizen", "officer", "supervisor", "reviewer"):
        await login(client, account)
        assert (await client.post(path, json=move)).status_code == 403

    await login(client, "admin")
    for category, department, expected in (
        ("harassment", "care", 403),
        ("other", "utilities", 409),
        ("unknown", "care", 409),
        ("water", "utilities", 409),
    ):
        assert (
            await client.post(
                path, json=dict(**intent(), category=category, department=department)
            )
        ).status_code == expected
    result = await client.post(path, json=move)
    assert result.status_code == 200, result.text
    receipt = result.json()
    assert receipt["state"] == "HUMAN_REVIEW" and receipt["category"] == "other"
    assert receipt["evidence_mode"] == "original" and receipt["followup"] == []
    assert receipt["deadline"] == row["deadline"] and receipt["episode"] == 2
    timeline = (await client.get("public/timeline/" + ref)).json()
    assert (
        next(item for item in timeline if item["stage"] == "Submitted")["department"]
        == "utilities"
    )
    assert (
        next(item for item in timeline if item["stage"] == "Department transfer")[
            "department"
        ]
        == "care"
    )
    assert (await client.post(path, json=move)).json() == receipt
    assert (
        await client.post(path, json=dict(move, operation=str(uuid4())))
    ).status_code == 409
    async with sessions() as db:
        task = await db.scalar(select(Outbox).where(Outbox.ref == ref))
        assert await db.scalar(
            select(Event).where(
                Event.kind == "case.transferred",
                Event.owner == "reviewer",
                Event.trace == row["trace"],
            )
        )
        audit = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        assert [
            a.decision["department"]
            for a in audit
            if a.decision["reason"] == "department transfer"
        ] == ["care"]
    await execute(task.id)
    async with sessions() as db:
        case = await db.get(Case, ref)
        assert (
            case.state == "HUMAN_REVIEW"
            and utc(case.deadline).isoformat() == row["deadline"]
        )
    for name in ("officer", "north", "supervisor"):
        await login(client, name)
        assert ref not in {r["ref"] for r in (await client.get("officer/queue")).json()}
        assert (await client.get(f"officer/{ref}/messages")).status_code == 403
    await login(client, "reviewer")
    r = next(r for r in (await client.get("officer/queue")).json() if r["ref"] == ref)
    assert r["department"] == "care" and r["zone"] == "Central"
    assert (
        await client.post(f"officer/{ref}/review", json=intent(r["version"]))
    ).status_code == 200
    await login(client)
    assert (
        next(r for r in (await client.get("grievances")).json() if r["ref"] == ref)[
            "category"
        ]
        == "other"
    )


async def test_admin_route_catalog_and_transfer_guards(client):
    protected = await create(client, "harassment", "Central", "Threat reported")
    closed = await create(client, "water", "Central", "Broken tap")
    async with sessions.begin() as db:
        (await db.get(Case, closed["ref"])).state = "CLOSED"
    await login(client, "admin")
    routes = (await client.get("admin/overview")).json()["departments"]
    assert {x["zone"] for x in routes} == {"Central", "North"}
    assert {k for row in routes for k in row["categories"]} == {
        "water",
        "other",
        "receipt",
    }
    for case, code in ((protected, 403), (closed, 409)):
        result = await client.post(
            f"admin/cases/{case['ref']}/transfer",
            json=dict(**intent(), category="other", department="care"),
        )
        assert result.status_code == code


async def test_transfer_hint_is_private_and_expiry_prevents_callback_leak(client):
    row = await create(
        client, "other", "Central", "Water supply has stopped near the park"
    )
    ref = row["ref"]
    await login(client, "reviewer")
    requested = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(note="Request a call", operation=str(uuid4())),
    )
    assert requested.status_code == 200
    await login(client)
    consent = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(contact="+91 98765 43210", consent=True, operation=str(uuid4())),
    )
    assert consent.status_code == 200, consent.text
    await login(client, "reviewer")
    assert "route_hint" not in next(
        r for r in (await client.get("officer/queue")).json() if r["ref"] == ref
    )
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 200
    await login(client, "admin")
    ticket = next(
        r for r in (await client.get("officer/queue")).json() if r["ref"] == ref
    )
    assert ticket["route_hint"] == {"category": "water", "department": "utilities"}
    response = await client.post(
        f"admin/cases/{ref}/transfer",
        json=dict(**intent(ticket["version"]), **ticket["route_hint"]),
    )
    assert response.status_code == 200
    await login(client, "officer")
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 404


async def test_linked_anchor_is_preserved_and_overdue_transfer_rechecks_sla(client):
    from datetime import timedelta

    from services.api.app.db import Incident, now, uid

    anchor = await create(client, "water", "Central", "Burst feeder pipe")
    child = await create(client, "water", "Central", "Nearby burst feeder pipe")
    incident_id = uid()
    deadline = now() - timedelta(hours=76)
    async with sessions.begin() as db:
        db.add(
            Incident(
                id=incident_id, anchor=anchor["ref"], zone="Central", service="water"
            )
        )
        await db.flush()
        for row in (anchor, child):
            case = await db.get(Case, row["ref"])
            case.state = "IN_PROGRESS"
            case.incident = incident_id
            case.deadline = deadline

    await login(client, "admin")

    async def move(ref):
        return await client.post(
            f"admin/cases/{ref}/transfer",
            json=dict(**intent(), category="other", department="care"),
        )

    assert (await move(anchor["ref"])).status_code == 409
    assert (await move(child["ref"])).status_code == 200
    items = {r["ref"]: r for r in (await client.get("officer/queue")).json()}
    assert items[anchor["ref"]]["incident"] == incident_id
    assert items[anchor["ref"]]["department"] == "utilities"
    moved = items[child["ref"]]
    assert not moved["incident"]
    assert moved["sla"]["needs_update"] and moved["sla"]["needs_review"]
    assert moved["deadline"] == deadline.isoformat()
    passport = (await client.get(f"officer/{child['ref']}/passport")).json()
    assert any(e["reason"] == "department transfer" and e["override"] for e in passport)


def test_specific_issue_precedes_generic_landmark():
    from services.api.app.lexicon import suggest

    active = {f"C{n:03d}" for n in range(1, 31)}
    for text, category in [
        ("The tap is dry for the past week", "C004"),
        ("The lamp outside school stopped working", "C009"),
        ("Drain pipe blocked near the water office", "C008"),
        ("Water seeping from irrigation canal", "C023"),
        ("Exposed wire on street light near water tank", "C010"),
        ("पाण्याच्या टाकीजवळ पथदिवा बंद आहे", "C009"),
        ("पानी की टंकी के पास नाली जाम है", "C008"),
        ("Threat outside the water department", "C026"),
        ("Harassment by the street light contractor", "C017"),
    ]:
        assert suggest(text, active) == category
    assert suggest("Threat near water tank", {"water", "harassment"}) == "harassment"


def test_category_aliases_are_literal():
    from services.api.app.lexicon import aliases, keywords

    assert "street light" in aliases("C009")
    assert "women's safety" in aliases("C017")
    assert all(not set(term).intersection("[]{}?*+\\") for term in keywords())


async def test_district_live_map_is_redacted_and_read_only(client):
    from services.api.app.geo import snap_pin

    case = await create(client, "water", "Central", "No water in the tap")
    private = await create(client, "harassment", "Central", "Threat near tap")
    ref = case["ref"]
    async with sessions.begin() as db:
        row = await db.get(Case, ref)
        row.lat, row.lon = 19.16321, 77.31234
    mine = next(c for c in (await client.get("grievances")).json() if c["ref"] == ref)
    assert mine["urgency"] == "normal"
    await login(client, "district")
    assert ref not in str((await client.get("officer/queue")).json())
    rows = {r["ref"]: r for r in (await client.get("officer/queue?live=true")).json()}
    assert private["ref"] not in rows
    r = rows[ref]
    assert r["impact"] == case["impact"] and r["linked_work"] == []
    assert r["oversight"] and not r["sla"] and r["urgency"] == "normal"
    assert "description" not in r and "chat" not in r
    assert (r["location"]["lat"], r["location"]["lon"]) == snap_pin(19.16321, 77.31234)
    assert r["location"]["precision"] == "snapped"
    assert (
        await client.post("officer/" + ref + "/review", json=intent())
    ).status_code == 403
