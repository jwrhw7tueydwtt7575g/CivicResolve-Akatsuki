import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import select
from test_api import client as client  # noqa: F401
from test_api import create, intent, login  # noqa: F401

from services.api.app.advisories import seed_demo
from services.api.app.db import AdvisoryFeedback, Audit, RegionalAdvisory, sessions
from services.api.app.importer import activate
from services.api.app.nanded_demo import activate_demo

DATASETS = Path("Datasets")


async def use_pack():
    if DATASETS.is_dir():
        await activate(DATASETS, seed=True)
    else:
        await activate_demo()


def publish_body(**over):
    base = dict(
        title_en="Water supply maintenance in Nanded",
        title_mr="पाणीपुरवठा देखभाल",
        title_hi="जल आपूर्ति रखरखाव",
        body_en="Synthetic demo: repair work is in progress",
        body_mr="काल्पनिक डेमो: दुरुस्ती सुरू आहे",
        body_hi="कृत्रिम डेमो: मरम्मत जारी है",
        severity="MEDIUM",
        status="IN_PROGRESS",
        confirm=True,
        operation=str(uuid4()),
    )
    base.update(over)
    return base


async def test_regions_overview_and_detail(client):
    await use_pack()
    await login(client, "citizen")
    rows = (await client.get("regions")).json()
    assert len(rows) == 16
    assert {r["zone"] for r in rows} >= {"Nanded", "Bhokar", "Loha", "Kandhar"}
    assert all(r["data_origin"] == "SYNTHETIC_DEMO" for r in rows)
    detail = (await client.get("regions/Nanded")).json()
    assert detail["zone"] == "Nanded"
    assert isinstance(detail["advisories"], list)
    assert isinstance(detail["clusters"], list)
    assert detail["last_sync"] and detail["data_origin"] == "SYNTHETIC_DEMO"
    assert (await client.get("regions/Atlantis")).status_code == 404
    # Never expose private fields anywhere in the regional feed.
    assert not {"owner", "raw_description", "vault", "unmask"} & set(detail)


async def test_publish_scope_and_human_verification(client):
    await use_pack()
    await login(client, "water")  # D002 officer, Nanded
    ok = await client.post(
        "regions/Nanded/advisories", json=publish_body(category="C004")
    )
    assert ok.status_code == 200, ok.text
    adv = ok.json()
    assert adv["verified"] is True
    assert adv["verified_by_role"] == "officer"
    assert adv["verified_by_dept"] == "D002"
    assert adv["verified_label"] == "Officer · D002"
    assert adv["audit_ref"] and adv["verified_at"]
    # Same officer cannot publish in another taluka.
    assert (
        await client.post("regions/Bhokar/advisories", json=publish_body())
    ).status_code == 403
    # Citizen cannot publish.
    await login(client, "citizen")
    assert (
        await client.post("regions/Nanded/advisories", json=publish_body())
    ).status_code == 403
    # Another department's officer cannot verify this advisory.
    await login(client, "routing")  # D020 officer
    r = await client.post(
        f"regions/Nanded/advisories/{adv['id']}/verify",
        json=dict(
            version=1, confirm=True, operation=str(uuid4()), status="IN_PROGRESS"
        ),
    )
    assert r.status_code == 403
    # Reviewer role cannot verify or publish either.
    await login(client, "safety")
    assert (
        await client.post(
            f"regions/Nanded/advisories/{adv['id']}/verify",
            json=dict(
                version=1, confirm=True, operation=str(uuid4()), status="IN_PROGRESS"
            ),
        )
    ).status_code == 403
    # Department supervisor (district-wide within dept) verifies and resolves.
    await login(client, "lead")  # D002 supervisor
    r = await client.post(
        f"regions/Nanded/advisories/{adv['id']}/verify",
        json=dict(
            version=1,
            confirm=True,
            operation=str(uuid4()),
            status="RESOLVED",
            body_en="Synthetic demo: work completed and verified",
        ),
    )
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["status"] == "RESOLVED" and done["eta_state"] == "RESOLVED"
    assert done["verified_by_role"] == "supervisor"
    assert done["version"] == 2


async def test_advisory_rejects_sensitive_risky_and_masks_pii(client):
    await use_pack()
    await login(client, "water")
    for code in ("C017", "C018", "C026", "C030"):
        r = await client.post(
            "regions/Nanded/advisories", json=publish_body(category=code)
        )
        assert r.status_code == 403, (code, r.text)
    risky = await client.post(
        "regions/Nanded/advisories",
        json=publish_body(body_en="There is a threat at the site"),
    )
    assert risky.status_code == 422
    masked = await client.post(
        "regions/Nanded/advisories",
        json=publish_body(body_en="Repair crew will call 9876543210 before visiting"),
    )
    assert masked.status_code == 200, masked.text
    body = masked.json()
    assert "9876543210" not in body["body"]
    assert "[PHONE_1]" in body["body"]


async def test_k_anonymity_and_restricted_exclusion(client):
    await use_pack()
    await login(client, "citizen")
    # Two public non-sensitive cases -> suppressed below k=3.
    await create(client, "C006", "Mukhed", "garbage collection missed near market")
    await create(client, "C006", "Mukhed", "garbage collection missed near market")
    detail = (await client.get("regions/Mukhed")).json()
    assert detail["clusters"] == []
    summary = next(
        r for r in (await client.get("regions")).json() if r["zone"] == "Mukhed"
    )
    assert summary["suppressed_aggregate_count"] == 0
    # Third case crosses k=3 -> cluster appears.
    await create(client, "C006", "Mukhed", "garbage collection missed near market")
    detail = (await client.get("regions/Mukhed")).json()
    assert [(c["category"], c["count"]) for c in detail["clusters"]] == [("C006", 3)]
    assert detail["clusters"][0]["suppressed_below_k"] is False
    summary = next(
        r for r in (await client.get("regions")).json() if r["zone"] == "Mukhed"
    )
    assert summary["suppressed_aggregate_count"] == 3

    # Restricted (risk-flagged C004) cases never appear in counts or clusters.
    for _ in range(3):
        await create(client, "C004", "Umri", "Threat noted, water supply issue")
    # Sensitive category case also excluded.
    await create(client, "C017", "Umri", "harassment complaint")
    detail = (await client.get("regions/Umri")).json()
    assert detail["clusters"] == []
    summary = next(
        r for r in (await client.get("regions")).json() if r["zone"] == "Umri"
    )
    assert summary["suppressed_aggregate_count"] == 0


async def test_advisory_idempotency_version_and_audit(client):
    await use_pack()
    await login(client, "water")
    payload = publish_body(
        category="C004",
        estimated_completion_at="2027-01-02T10:00:00+00:00",
    )
    a = (await client.post("regions/Nanded/advisories", json=payload)).json()
    b = (await client.post("regions/Nanded/advisories", json=payload)).json()
    assert a["id"] == b["id"]
    # Same operation id with a different payload -> 409.
    reuse = await client.post(
        "regions/Nanded/advisories",
        json={**payload, "title_en": "A different title entirely"},
    )
    assert reuse.status_code == 409
    adv_id = a["id"]
    v_body = dict(
        version=1,
        confirm=True,
        operation=str(uuid4()),
        status="RESOLVED",
        body_en="Work completed",
    )
    v1 = (
        await client.post(f"regions/Nanded/advisories/{adv_id}/verify", json=v_body)
    ).json()
    assert v1["version"] == 2 and v1["status"] == "RESOLVED"
    # Replay of the same operation returns the same receipt.
    v2 = (
        await client.post(f"regions/Nanded/advisories/{adv_id}/verify", json=v_body)
    ).json()
    assert v2["version"] == 2 and v2["updated"] == v1["updated"]
    # A new operation with a stale version is rejected.
    stale = await client.post(
        f"regions/Nanded/advisories/{adv_id}/verify",
        json={**v_body, "operation": str(uuid4())},
    )
    assert stale.status_code == 409
    # Audit rows carry the human actor, never AI_SYSTEM.
    async with sessions() as db:
        rows = list(await db.scalars(select(Audit).where(Audit.trace == adv_id)))
        row = await db.get(RegionalAdvisory, adv_id)
    assert rows and all(r.actor != "AI_SYSTEM" for r in rows)
    assert any(r.actor == "water" for r in rows)
    assert row.resolved_at is not None and row.verified_by == "water"


async def test_feedback_dedup_and_no_auto_resolve(client):
    await use_pack()
    await login(client, "water")
    adv = (
        await client.post(
            "regions/Nanded/advisories", json=publish_body(category="C004")
        )
    ).json()
    aid, zone = adv["id"], "Nanded"
    url = f"regions/{zone}/advisories/{aid}/feedback"
    await login(client, "citizen")
    op = str(uuid4())
    f1 = (await client.post(url, json=dict(vote="STILL_ACTIVE", operation=op))).json()
    assert f1["confirm_active_count"] == 1
    assert f1["confirm_fixed_count"] == 0
    assert f1["my_vote"] == "STILL_ACTIVE"
    replay = (
        await client.post(url, json=dict(vote="STILL_ACTIVE", operation=op))
    ).json()
    assert replay == f1
    assert (
        await client.post(url, json=dict(vote="FIXED_CONFIRMED", operation=op))
    ).status_code == 409
    # Changing vote with a new operation updates the same row (still 1 owner).
    f2 = (
        await client.post(
            url, json=dict(vote="FIXED_CONFIRMED", operation=str(uuid4()))
        )
    ).json()
    assert f2["confirm_active_count"] == 0 and f2["confirm_fixed_count"] == 1
    await login(client, "second")
    f3 = (
        await client.post(url, json=dict(vote="STILL_ACTIVE", operation=str(uuid4())))
    ).json()
    assert f3["confirm_active_count"] == 1 and f3["confirm_fixed_count"] == 1
    # Feedback never resolves or changes the advisory status.
    detail = (await client.get(f"regions/{zone}")).json()
    got = next(a for a in detail["advisories"] if a["id"] == aid)
    assert got["status"] == "IN_PROGRESS" and got["eta_state"] != "RESOLVED"
    reactivated = (
        await client.post(url, json=dict(vote="STILL_ACTIVE", operation=str(uuid4())))
    ).json()
    assert reactivated["confirm_active_count"] == 1
    assert reactivated["confirm_fixed_count"] == 1
    async with sessions() as db:
        rows = list(
            await db.scalars(
                select(AdvisoryFeedback).where(AdvisoryFeedback.advisory_id == aid)
            )
        )
    assert len(rows) == 2  # one deduplicated row per (advisory, owner)
    assert {r.owner for r in rows} == {"citizen", "second"}
    # Staff cannot vote.
    await login(client, "water")
    assert (
        await client.post(url, json=dict(vote="STILL_ACTIVE", operation=str(uuid4())))
    ).status_code == 403


async def all_events(client):
    out, after = [], 0
    while True:
        batch = (await client.get(f"events?after={after}")).json()
        if not batch:
            return out
        out += batch
        after = batch[-1]["seq"]


async def test_chat_region_status_grounded_multilingual(client):
    await use_pack()
    seeded = await seed_demo()
    assert seeded["skipped"] >= 0
    await login(client, "citizen")
    for text, zone in [
        ("What is going on in Bhokar?", "Bhokar"),
        ("नांदेड मध्ये काय चालू आहे?", "Nanded"),
        ("भोकर मध्ये पाणी कधी येणार?", "Bhokar"),
        ("भोकरमध्ये काय चालले आहे?", "Bhokar"),
        ("भोकर में क्या चल रहा है?", "Bhokar"),
    ]:
        chat_id = (await client.post("intake/sessions")).json()["chat"]
        r = await client.post(
            f"intake/sessions/{chat_id}/messages",
            json=dict(text=text, version=0),
        )
        assert r.status_code == 200, (text, r.text)
        events = await all_events(client)
        mine = [e for e in events if e["chat"] == chat_id]
        statuses = [e for e in mine if e["kind"] == "region_status"]
        assert statuses, text
        payload = statuses[-1]["payload"]
        assert payload["zone"] == zone
        detail = (await client.get(f"regions/{zone}")).json()
        assert [a["id"] for a in payload["advisories"]] == [
            a["id"] for a in detail["advisories"]
        ]
        assert payload["eta"] == detail["next_eta"]
        assert payload["verified_count"] == detail["verified_count"]
        deltas = [e for e in mine if e["kind"] == "message.delta"]
        assert deltas and zone in deltas[-1]["payload"]["text"]
        snap = (await client.get("intake/sessions")).json()
        assert next(h for h in snap if h["chat"] == chat_id)["version"] == 0
    nanded = (await client.get("regions/Nanded")).json()
    assert nanded["next_eta"] is not None
    assert any(a["verified"] for a in nanded["advisories"])


async def test_seed_demo_idempotent_and_dev_gated(client, monkeypatch):
    await use_pack()
    await seed_demo()
    again = await seed_demo()
    assert again["seeded"] == 0
    async with sessions() as db:
        rows = list(await db.scalars(select(RegionalAdvisory)))
        demo = [r for r in rows if r.id.startswith("demo-")]
        audits = list(
            await db.scalars(select(Audit).where(Audit.trace.in_([r.id for r in demo])))
        )
    assert len(demo) == 6
    assert all(r.verified_by and r.audit_id for r in demo)
    assert len(audits) == 6 and all(a.actor != "AI_SYSTEM" for a in audits)
    monkeypatch.setenv("MODE", "production")
    with pytest.raises(ValueError):
        await seed_demo()


def test_alembic_upgrade_downgrade(tmp_path):
    db = tmp_path / "mig.db"
    env = dict(os.environ, DATABASE_URL=f"sqlite+aiosqlite:///{db}")
    env.pop("PYTHONDONTWRITEBYTECODE", None)

    def run(*args):
        r = subprocess.run(
            [sys.executable, "-m", "alembic", *args],
            env=env,
            capture_output=True,
            text=True,
        )
        assert r.returncode == 0, r.stderr

    run("upgrade", "head")
    import sqlite3

    def location_columns():
        with sqlite3.connect(db) as conn:
            assert not conn.execute("pragma foreign_key_check").fetchall()
            return {r[1] for r in conn.execute("pragma table_info(completion_photos)")}

    fields = {
        "lat",
        "lon",
        "accuracy_m",
        "location_source",
        "captured_at",
        "distance_to_case_m",
        "geotag_mismatch",
    }

    def table_names():
        with sqlite3.connect(db) as conn:
            return {
                r[0]
                for r in conn.execute(
                    "select name from sqlite_master where type='table'"
                )
            }

    notif_tables = {
        "notification_preferences",
        "notification_outbox",
        "notification_deliveries",
    }
    workflow_tables = {"case_workflow", "policy_revisions"}

    def has_alert():
        with sqlite3.connect(db) as conn:
            return "alert" in {
                r[1] for r in conn.execute("pragma table_info(notification_outbox)")
            }

    assert "hotspot_reports" in table_names()
    run("downgrade", "-1")
    assert "hotspot_reports" not in table_names()
    assert has_alert()
    run("downgrade", "-1")
    assert has_alert()
    run("downgrade", "-1")
    assert not has_alert()
    assert workflow_tables <= table_names()
    run("downgrade", "-1")
    assert not workflow_tables & table_names()
    assert notif_tables <= table_names()
    assert fields <= location_columns()
    run("downgrade", "-1")
    assert not notif_tables & table_names()
    assert fields <= location_columns()
    run("downgrade", "-1")
    assert not fields & location_columns()
    run("upgrade", "head")
    con = sqlite3.connect(db)
    tables = {
        r[0] for r in con.execute("select name from sqlite_master where type='table'")
    }
    assert {"regional_advisories", "advisory_feedback", "events"} <= tables
    ver = con.execute("select version_num from alembic_version").fetchone()[0]
    assert {"incident_support", "completion_photos"} <= tables
    assert {"telegram_links", "telegram_offsets"} <= tables
    assert {"repair_checks", "local_recognition"} <= tables
    assert notif_tables <= tables
    assert workflow_tables <= tables
    assert ver == "fe73a1dc0501"
    con.execute("""insert into case_workflow(id,created,ref,kind,data,key)
        values('w',CURRENT_TIMESTAMP,'r','credit','{}','v2:r:1')""")
    con.execute("""insert into repair_checks(id,created,owner,zone,ref,episode,issue,encrypted,digest,result,award)
        values('c',CURRENT_TIMESTAMP,'o','z','r',1,'incomplete',X'00','digest','confirmed','v2:r:1')""")
    for table in ("case_workflow", "repair_checks"):
        for stmt in (
            f"update {table} set ref='other'",
            f"delete from {table}",
            f"insert or replace into {table} select * from {table}",
        ):
            with pytest.raises(sqlite3.IntegrityError, match="append-only"):
                con.execute(stmt)

    con.execute("""insert into audit(id,created,actor,trace,decision,seq,previous,checksum)
        values('a',CURRENT_TIMESTAMP,'staff','t','{}',1,'start','end')""")
    for stmt in (
        "update audit set actor='other'",
        "delete from audit",
        "insert or replace into audit select * from audit",
    ):
        with pytest.raises(sqlite3.IntegrityError, match="append-only"):
            con.execute(stmt)
    assert con.execute("select actor from audit").fetchone() == ("staff",)
    con.close()
    con = sqlite3.connect(db)
    cols = {r[1]: r for r in con.execute("PRAGMA table_info(events)")}
    assert cols["owner"][3] == 0 and cols["chat"][3] == 0  # nullable after upgrade
    msg_cols = {r[1] for r in con.execute("PRAGMA table_info(case_messages)")}
    assert "episode" in msg_cols


async def test_public_demo_map_without_challenge_data(client, monkeypatch):
    await activate_demo()
    await login(client, "citizen")
    zones = {r["zone"] for r in (await client.get("regions")).json()}
    assert len(zones) == 16 and {"Bhokar", "Nanded", "Mukhed"} <= zones
    monkeypatch.setenv("MODE", "production")
    with pytest.raises(ValueError):
        await activate_demo()


async def test_featured_headline_follows_publication_and_resolution(client):
    await use_pack()
    await login(client, "water")
    # A random hex suffix could contain four consecutive digits and trigger
    # masking. Exercise that case deliberately throughout the notice lifetime.
    title = "Reservoir maintenance ae7866"
    public_title = "Reservoir maintenance ae[NUMBER_1]"
    result = await client.post(
        "regions/Nanded/advisories",
        json=publish_body(title_en=title, severity="HIGH", category="C004"),
    )
    assert result.status_code == 200
    notice = result.json()

    async def headline():
        rows = (await client.get("regions")).json()
        return next(row["headline"] for row in rows if row["zone"] == "Nanded")

    assert notice["title"] == public_title
    assert (await headline())["en"] == public_title
    assert (await headline())["mr"] == publish_body()["title_mr"]
    done = await client.post(
        f"regions/Nanded/advisories/{notice['id']}/verify",
        json=dict(
            version=notice["version"],
            status="RESOLVED",
            confirm=True,
            operation=str(uuid4()),
        ),
    )
    assert done.status_code == 200
    assert (await headline() or {}).get("en") != public_title


async def test_unknown_catalogue_service_routes_from_imported_data(client, tmp_path):
    # None of these codes, area names or labels are in the built-in lexicon.
    import json

    code = "type" + uuid4().hex[:6]
    (tmp_path / "department_directory.csv").write_text(
        "department,zone\nparks,Riverbend\n"
    )
    (tmp_path / "grievance_category_master.csv").write_text(
        f"category,department,zone,sensitive,hidden,eligible,sla_hours\n{code},parks,Riverbend,false,false,false,36\n"
    )
    (tmp_path / "mock_grievance_history.csv").write_text(
        "id,category,zone,opened,description\n"
    )
    (tmp_path / "labels.json").write_text(json.dumps({code: "Broken fountain"}))
    await activate(tmp_path, seed=True)
    chat = (await client.post("intake/sessions")).json()["chat"]
    reply = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="Broken fountain in Riverbend", version=0),
    )
    assert reply.status_code == 200
    draft = reply.json()["draft"]
    assert draft["category"] == code and draft["zone"] == "Riverbend"
    assert draft["missing"] == ["affected"]
    assert draft["urgency"] == "normal"
