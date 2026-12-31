"""Development-only idempotent seed for Officer Dashboard queue, history & pins.

Refuses to run outside MODE=development. Uses deterministic IDs so repeated runs
never duplicate rows. All records are synthetic demo data with zero real PII.
Only non-sensitive, non-hidden public categories are seeded.
"""

import argparse
import asyncio
import os
from datetime import timedelta

from sqlalchemy import select

from . import news
from .db import (
    Audit,
    Case,
    CaseMessage,
    Category,
    Chat,
    Department,
    Support,
    User,
    engine,
    now,
    sessions,
    uid,
)
from .domain import current
from .geo import valid_pin

# (stable_suffix, dept, zone, cat, state, urgency, affected, deadline_offset_h, lat, lon, locality, description, supporters, officer_note, citizen_note)
DEMO_CASES = [
    # D002 Water — Nanded (accounts: water, lead)
    (
        "W001",
        "D002",
        "Nanded",
        "C003",
        "HUMAN_REVIEW",
        "high",
        65,
        -28,
        19.1628,
        77.3164,
        "Vazirabad Main Road",
        "Synthetic demo: burst feeder pipe flooding Vazirabad main road near water tank.",
        3,
        None,
        "Water has been leaking since yesterday evening near the junction.",
    ),
    (
        "W002",
        "D002",
        "Nanded",
        "C005",
        "ASSIGNED",
        "high",
        40,
        -11,
        19.1561,
        77.3092,
        "Shivaji Nagar Lane 4",
        "Synthetic demo: muddy discoloration reported in morning tap water supply.",
        2,
        "Water quality sample team dispatched to Shivaji Nagar.",
        "Tap water looks cloudy after pipeline work.",
    ),
    (
        "W003",
        "D002",
        "Nanded",
        "C004",
        "REOPENED",
        "high",
        30,
        -6,
        19.1742,
        77.3105,
        "Taroda Naka",
        "Synthetic demo: low pressure returned on morning shift after valve adjustment.",
        2,
        "Reopened for second pressure check during peak morning supply.",
        "Issue came back today; upper floors are still not getting water.",
    ),
    (
        "W004",
        "D002",
        "Nanded",
        "C003",
        "IN_PROGRESS",
        "normal",
        22,
        14,
        19.1489,
        77.3218,
        "CIDCO Sector C",
        "Synthetic demo: slow joint seepage along distribution valve chamber.",
        1,
        "Excavation and gasket replacement in progress by ward crew.",
        "Small continuous leak near the corner chamber.",
    ),
    (
        "W005",
        "D002",
        "Nanded",
        "C004",
        "ASSIGNED",
        "normal",
        18,
        36,
        19.1684,
        77.3256,
        "Anand Nagar",
        "Synthetic demo: morning supply shifted late by two hours on east feeder.",
        1,
        "Scheduled feeder balancing check this afternoon.",
        None,
    ),
    (
        "W006",
        "D002",
        "Nanded",
        "C003",
        "IN_PROGRESS",
        "low",
        6,
        52,
        19.1534,
        77.3198,
        "Itwara Bazaar",
        "Synthetic demo: minor drip at public standpost tap requiring washer change.",
        1,
        "Plumber assigned with spare brass washer kit.",
        None,
    ),
    (
        "W007",
        "D002",
        "Nanded",
        "C004",
        "RESOLVED",
        "normal",
        28,
        -48,
        19.1708,
        77.3029,
        "Bhagya Nagar",
        "Synthetic demo: restored normal pressure after airlock purge on sub-main.",
        2,
        "Airlock cleared and supply pressure verified at standpost. Awaiting citizen confirmation.",
        "Supply resumed smoothly this morning, will confirm shortly.",
    ),
    (
        "W008",
        "D002",
        "Nanded",
        "C003",
        "CLOSED",
        "normal",
        15,
        -120,
        19.1588,
        77.3292,
        "Kala Mandir Road",
        "Synthetic demo: leaking elbow joint replaced and road patch restored.",
        1,
        "Joint replaced and pressure tested for 24 hours.",
        "Confirmed fixed, thank you for the quick repair.",
    ),
    (
        "W009",
        "D002",
        "Nanded",
        "C005",
        "CLOSED",
        "high",
        50,
        -192,
        19.1456,
        77.3114,
        "Degloor Naka",
        "Synthetic demo: chlorination dosing corrected and lab sample cleared safe.",
        3,
        "Residual chlorine verified within safe limits; case closed.",
        "Water is clear and normal again.",
    ),
    # Additional D002 Water — Nanded test cases (W010-W021)
    (
        "W010",
        "D002",
        "Nanded",
        "C003",
        "HUMAN_REVIEW",
        "high",
        90,
        -40,
        19.1691,
        77.3069,
        "Guru Nanak Nagar",
        "Synthetic demo: major underground feeder rupture causing pooling across crossroad.",
        3,
        None,
        "Strong water flow escaping under asphalt since two nights ago.",
    ),
    (
        "W011",
        "D002",
        "Nanded",
        "C005",
        "ASSIGNED",
        "high",
        55,
        -18,
        19.1656,
        77.3142,
        "Workshop Corner",
        "Synthetic demo: foul odor and silt reported in morning supply from overhead tank.",
        2,
        "Chlorination and turbidity inspection crew assigned urgently.",
        "Entire lane received brownish water today.",
    ),
    (
        "W012",
        "D002",
        "Nanded",
        "C004",
        "IN_PROGRESS",
        "high",
        48,
        -4,
        19.1618,
        77.3106,
        "Hingoli Gate",
        "Synthetic demo: no water pressure for 36 hours across 4 apartment blocks.",
        3,
        "Sluice valve actuator jammed; maintenance team cutting over bypass line.",
        "Overhead tanks are completely empty since yesterday.",
    ),
    (
        "W013",
        "D002",
        "Nanded",
        "C004",
        "ASSIGNED",
        "normal",
        26,
        10,
        19.1778,
        77.3212,
        "Vishnu Nagar",
        "Synthetic demo: alternating morning water timing delayed by 90 minutes.",
        1,
        "Checking distribution schedule with zone operator.",
        "Supply starts much later than posted schedule.",
    ),
    (
        "W014",
        "D002",
        "Nanded",
        "C003",
        "IN_PROGRESS",
        "normal",
        19,
        28,
        19.1498,
        77.3041,
        "Kautha Colony",
        "Synthetic demo: leaking ferrule joint near house connection cluster.",
        2,
        "Trench opened; coupling replacement underway.",
        "Continuous puddle forming beside the footpath.",
    ),
    (
        "W015",
        "D002",
        "Nanded",
        "C003",
        "ASSIGNED",
        "low",
        8,
        60,
        19.1726,
        77.3268,
        "Naik Nagar",
        "Synthetic demo: minor seepage around road-side air release valve cover.",
        1,
        "Scheduled for routine seal tightening this week.",
        None,
    ),
    (
        "W016",
        "D002",
        "Nanded",
        "C003",
        "RESOLVED",
        "normal",
        24,
        18,
        19.1526,
        77.3159,
        "Gandhi Nagar",
        "Synthetic demo: service pipe clamp replaced and leakage completely stopped.",
        2,
        "Clamp fitted and pressure checked at peak flow. Awaiting citizen confirmation.",
        "Leak stopped completely; will accept after morning supply.",
    ),
    (
        "W017",
        "D002",
        "Nanded",
        "C004",
        "RESOLVED",
        "normal",
        32,
        36,
        19.1649,
        77.3304,
        "Nagsen Nagar",
        "Synthetic demo: booster pump relay replaced, restoring full tail-end pressure.",
        2,
        "Tail-end houses verified receiving normal pressure. Ready for confirmation.",
        None,
    ),
    (
        "W018",
        "D002",
        "Nanded",
        "C005",
        "RESOLVED",
        "low",
        12,
        48,
        19.1442,
        77.3204,
        "Farande Nagar",
        "Synthetic demo: dead-end line flushed after minor sediment complaint.",
        1,
        "Line flushed and lab turbidity reading passed cleanly.",
        "Water looks much clearer now.",
    ),
    (
        "W019",
        "D002",
        "Nanded",
        "C003",
        "CLOSED",
        "high",
        60,
        -96,
        19.1592,
        77.3211,
        "Doctor Lane",
        "Synthetic demo: burst CI main section replaced and trench compacted.",
        3,
        "Section replaced, disinfected, and restored after citizen sign-off.",
        "Confirmed fixed and road surface restored.",
    ),
    (
        "W020",
        "D002",
        "Nanded",
        "C004",
        "CLOSED",
        "normal",
        22,
        -168,
        19.1549,
        77.3279,
        "Mondha Market",
        "Synthetic demo: non-return valve serviced eliminating airlock delays.",
        1,
        "Supply tested across two consecutive cycles; case closed.",
        "Morning water pressure is back to normal.",
    ),
    (
        "W021",
        "D002",
        "Nanded",
        "C005",
        "CLOSED",
        "normal",
        36,
        -240,
        19.1753,
        77.3162,
        "Srinagar",
        "Synthetic demo: sump tank cleaned and chlorine residual verified safe.",
        2,
        "Cleaning certificate logged and follow-up test passed.",
        "Thank you, water quality is good now.",
    ),
    # D001 Roads — Nanded (account: roads)
    (
        "R001",
        "D001",
        "Nanded",
        "C001",
        "ASSIGNED",
        "high",
        45,
        -18,
        19.1662,
        77.3131,
        "Workshop Corner",
        "Synthetic demo: deep pothole at turn causing two-wheeler skids during evening traffic.",
        3,
        "Cold-mix emergency patch team scheduled tonight.",
        "Several commuters nearly fell near the signal.",
    ),
    (
        "R002",
        "D001",
        "Nanded",
        "C002",
        "IN_PROGRESS",
        "normal",
        16,
        22,
        19.1597,
        77.3125,
        "Station Road",
        "Synthetic demo: broken paving slabs along pedestrian footpath near gate.",
        1,
        "Damaged slabs lifted; fresh interlocking pavers laying underway.",
        None,
    ),
    (
        "R003",
        "D001",
        "Nanded",
        "C001",
        "HUMAN_REVIEW",
        "normal",
        24,
        44,
        19.1512,
        77.3056,
        "Kautha Approach",
        "Synthetic demo: uneven road depression after utility trench backfill.",
        1,
        None,
        "Trench sank down after rain.",
    ),
    (
        "R004",
        "D001",
        "Nanded",
        "C001",
        "RESOLVED",
        "normal",
        20,
        -72,
        19.1715,
        77.3192,
        "Bhagya Nagar Circle",
        "Synthetic demo: junction potholes filled and compacted with bitumen.",
        2,
        "Resurfaced and inspected after compaction. Ready for citizen confirmation.",
        None,
    ),
    (
        "R005",
        "D001",
        "Nanded",
        "C002",
        "CLOSED",
        "low",
        10,
        -168,
        19.1614,
        77.3237,
        "Vazirabad Park Walk",
        "Synthetic demo: missing slab replaced near park walkway entrance.",
        1,
        "Slab replaced and level verified; closed after citizen sign-off.",
        "Walkway is safe now.",
    ),
    # D003 Sanitation — Nanded (account: sanitation)
    (
        "S001",
        "D003",
        "Nanded",
        "C007",
        "HUMAN_REVIEW",
        "high",
        35,
        -9,
        19.1544,
        77.3249,
        "Itwara Market East",
        "Synthetic demo: uncollected waste pile blocking market side lane.",
        2,
        None,
        "Garbage has not been cleared for three days.",
    ),
    (
        "S002",
        "D003",
        "Nanded",
        "C008",
        "IN_PROGRESS",
        "normal",
        28,
        12,
        19.1468,
        77.3176,
        "Degloor Naka Drain",
        "Synthetic demo: stormwater grate clogged with silt and plastic debris.",
        2,
        "Desilting truck on site clearing inlet grate.",
        None,
    ),
    (
        "S003",
        "D003",
        "Nanded",
        "C006",
        "ASSIGNED",
        "low",
        12,
        30,
        19.1502,
        77.3274,
        "CIDCO Lane 7",
        "Synthetic demo: morning door-to-door collection van skipped lane.",
        1,
        "Route supervisor alerted for tomorrow morning pickup.",
        None,
    ),
    (
        "S004",
        "D003",
        "Nanded",
        "C008",
        "CLOSED",
        "normal",
        18,
        -144,
        19.1695,
        77.3081,
        "Guru Nanak Nagar",
        "Synthetic demo: choked roadside drain cleared and disinfected.",
        1,
        "Drain flowing freely after jetting cleanup.",
        "Confirmed clean and clear.",
    ),
    # D005 Streetlights — Nanded (account: lights; non-sensitive C009 only)
    (
        "L001",
        "D005",
        "Nanded",
        "C009",
        "ASSIGNED",
        "high",
        40,
        -15,
        19.1672,
        77.3281,
        "Anand Nagar Crossing",
        "Synthetic demo: four consecutive LED streetlamps dark at evening crossing.",
        2,
        "Feeder breaker trip suspected; electrical van assigned.",
        "Junction is completely dark after 7 PM.",
    ),
    (
        "L002",
        "D005",
        "Nanded",
        "C009",
        "IN_PROGRESS",
        "normal",
        14,
        28,
        19.1765,
        77.3198,
        "Airport Road",
        "Synthetic demo: flickering pole fixture near bus stop shelter.",
        1,
        "Driver module replacement in progress.",
        None,
    ),
    (
        "L003",
        "D005",
        "Nanded",
        "C009",
        "RESOLVED",
        "low",
        9,
        -60,
        19.1642,
        77.3224,
        "Kala Mandir Lane",
        "Synthetic demo: single pole lamp replaced with 60W LED unit.",
        1,
        "Lamp tested on dusk timer; awaiting citizen confirmation.",
        None,
    ),
    (
        "L004",
        "D005",
        "Nanded",
        "C009",
        "CLOSED",
        "normal",
        20,
        -210,
        19.1569,
        77.3065,
        "Shivaji Nagar Park",
        "Synthetic demo: timer switch reset and 3 lamps restored around park loop.",
        2,
        "All park loop fixtures verified ON after sunset.",
        "All lights working cleanly now.",
    ),
    # D012 Transport — Nanded (account: transport)
    (
        "T001",
        "D012",
        "Nanded",
        "C021",
        "ASSIGNED",
        "normal",
        25,
        -4,
        19.1578,
        77.3144,
        "Nanded Bus Stand Bay 3",
        "Synthetic demo: torn roof sheet and faded route board at bay shelter.",
        2,
        "Inspection complete; replacement sheet requisitioned.",
        None,
    ),
    (
        "T002",
        "D012",
        "Nanded",
        "C021",
        "CLOSED",
        "low",
        14,
        -150,
        19.1605,
        77.3108,
        "Railway Crossing Stop",
        "Synthetic demo: timetable signage repainted and bench bolted down.",
        1,
        "Signage readable and bench secured; citizen confirmed.",
        "Thank you, shelter looks neat now.",
    ),
    # D020 Routing — Nanded (account: routing)
    (
        "X001",
        "D020",
        "Nanded",
        "C028",
        "IN_PROGRESS",
        "normal",
        8,
        18,
        19.1621,
        77.3189,
        "Civic Centre Desk",
        "Synthetic demo: complaint misrouted between water and drainage ward queues.",
        1,
        "Reclassifying ticket to drainage crew for field inspection.",
        None,
    ),
    (
        "X002",
        "D020",
        "Nanded",
        "C028",
        "CLOSED",
        "low",
        5,
        -132,
        19.1636,
        77.3151,
        "Central Helpdesk",
        "Synthetic demo: transferred duplicate ward routing case to correct officer.",
        1,
        "Transferred and resolved by owning department.",
        "Received update from the right department.",
    ),
]


async def _find_staff(db, dept_code: str, zone: str) -> str:
    row = await db.scalar(
        select(User.id)
        .where(
            User.role.in_(["officer", "supervisor"]),
            User.dept == dept_code,
            (User.zone == zone) | User.zone.is_(None),
        )
        .order_by(User.role.asc(), User.id)
        .limit(1)
    )
    return row or "citizen"


async def _add_audit_chain(db, case: Case, owner: str, staff: str, pack: str):
    steps = [(owner, "confirmed", "SUBMITTED")]
    if case.state in ("ASSIGNED", "IN_PROGRESS", "REOPENED", "RESOLVED", "CLOSED"):
        steps.append(("AI_SYSTEM", "ASSIGN", "ASSIGNED"))
    if case.state in ("IN_PROGRESS", "REOPENED", "RESOLVED", "CLOSED"):
        steps.append((staff, "review started", "IN_PROGRESS"))
    if case.state in ("REOPENED", "RESOLVED", "CLOSED"):
        steps.append((staff, "completion submitted", "RESOLVED"))
    if case.state == "REOPENED":
        steps.append((owner, "reopened", "REOPENED"))
    if case.state == "CLOSED":
        steps.append((owner, "accepted", "CLOSED"))
    for idx, (actor, reason, state) in enumerate(steps, 1):
        db.add(
            Audit(
                id=uid(),
                actor=actor,
                ref=case.id,
                trace=case.trace,
                decision=dict(
                    episode=2 if state == "REOPENED" else 1,
                    rule=pack,
                    state=state,
                    version=idx,
                    reason=reason,
                    model="human-v1" if actor != "AI_SYSTEM" else "policy-v1",
                    confidence=0.92 if actor == "AI_SYSTEM" else None,
                    evidence=[],
                    synthetic_demo=True,
                ),
            )
        )
        await db.flush()


async def seed_officer_demo():
    if os.getenv("MODE", "development") != "development":
        raise ValueError("development only")
    created = skipped = 0
    news_count = 0
    async with sessions.begin() as db:
        pack = await current(db)
        owner = await db.scalar(select(User.id).where(User.id == "citizen"))
        second = await db.scalar(select(User.id).where(User.id == "second"))
        if not owner:
            raise ValueError("seed demo accounts first")
        at = now()
        for (
            suffix,
            dept_code,
            zone,
            cat_code,
            state,
            urgency,
            affected,
            due_offset_h,
            lat,
            lon,
            locality,
            description,
            supporters,
            officer_note,
            citizen_note,
        ) in DEMO_CASES:
            case_id = f"CR-DEMO00000000{suffix}"
            chat_id = f"demo-officer-chat-{suffix.lower()}"
            if await db.get(Case, case_id):
                skipped += 1
                continue
            cat = (
                await db.execute(
                    select(Category)
                    .join(Department)
                    .where(
                        Department.pack == pack,
                        Department.code == dept_code,
                        Department.zone == zone,
                        Category.code == cat_code,
                        ~Category.sensitive,
                        ~Category.hidden,
                    )
                )
            ).scalar_one_or_none()
            if not cat or not valid_pin(lat, lon):
                skipped += 1
                continue
            created_at = at - timedelta(hours=max(12, abs(due_offset_h) + 24))
            deadline = at + timedelta(hours=due_offset_h)
            draft = dict(
                description=description,
                category=cat_code,
                zone=zone,
                urgency=urgency,
                affected=affected,
                risk=False,
                lang="en",
                lat=lat,
                lon=lon,
                locality=locality,
                location_precision="pin",
                channel="demo_seed",
            )
            if not await db.get(Chat, chat_id):
                db.add(
                    Chat(
                        id=chat_id,
                        owner=owner,
                        draft=draft,
                        version=1,
                        pack=pack,
                        created=created_at,
                    )
                )
                await db.flush()
            case = Case(
                id=case_id,
                chat=chat_id,
                owner=owner,
                pack=pack,
                category=cat.id,
                state=state,
                version=3 if state in ("RESOLVED", "CLOSED", "REOPENED") else 1,
                restricted=False,
                deadline=deadline,
                episode=2 if state == "REOPENED" else 1,
                trace=f"demo-trace-{suffix.lower()}",
                details=draft,
                lat=lat,
                lon=lon,
                locality=locality,
                location_precision="pin",
                created=created_at,
            )
            db.add(case)
            await db.flush()
            staff = await _find_staff(db, dept_code, zone)
            await _add_audit_chain(db, case, owner, staff, pack)
            if supporters > 1 and second:
                sup_chat_id = f"demo-support-chat-{suffix.lower()}"
                if not await db.get(Chat, sup_chat_id):
                    db.add(
                        Chat(
                            id=sup_chat_id,
                            owner=second,
                            draft=draft,
                            version=1,
                            pack=pack,
                            created=created_at + timedelta(hours=1),
                        )
                    )
                    await db.flush()
                db.add(
                    Support(
                        id=f"demo-support-{suffix.lower()}",
                        ref=case.id,
                        owner=second,
                        chat=sup_chat_id,
                        created=created_at + timedelta(hours=1),
                    )
                )
            if citizen_note:
                db.add(
                    CaseMessage(
                        id=uid(),
                        ref=case.id,
                        actor=owner,
                        sender="citizen",
                        kind="message",
                        body=citizen_note,
                        created=created_at + timedelta(hours=2),
                    )
                )
            if officer_note and staff != "citizen":
                db.add(
                    CaseMessage(
                        id=uid(),
                        ref=case.id,
                        actor=staff,
                        sender="officer",
                        kind="message",
                        body=officer_note,
                        created=created_at + timedelta(hours=6),
                    )
                )
            created += 1
        articles = await news.seed_demo(db)
        news_count = len(articles)
    result = dict(cases_seeded=created, skipped=skipped, news_articles=news_count)
    print(result)
    return result


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--seed", action="store_true")
    args = cli.parse_args()

    async def run():
        try:
            await seed_officer_demo()
        finally:
            await engine.dispose()

    asyncio.run(run())
