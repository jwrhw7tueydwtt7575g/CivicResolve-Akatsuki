"""Run against a dedicated, empty local fixture stack. No account details in output."""

import argparse
import json
import time
from pathlib import Path
from uuid import uuid4

import httpx
from dotenv import dotenv_values


def intent(version):
    return dict(operation=str(uuid4()), confirm=True, version=version)


def capture(env, port):
    api = httpx.Client(base_url=f"http://127.0.0.1:{port}/api/v1/", timeout=20)

    def call(method, path, data=None):
        resp = api.request(method, path, json=data)
        resp.raise_for_status()
        return resp.json()

    def login(account):
        token = call(
            "POST", "auth", dict(account=account, password=env["DEMO_PASSWORD"])
        )["token"]
        api.headers["authorization"] = "Bearer " + token

    def create(category, description, expected):
        chat = call("POST", "intake/sessions")["chat"]
        path = f"intake/sessions/{chat}/"
        draft = call(
            "PUT",
            path + "draft",
            dict(
                version=0,
                category=category,
                description=description,
                zone="Central",
                urgency="normal",
                affected=3,
            ),
        )
        body = intent(draft["version"])
        case = call("POST", path + "confirm", body)
        ref = case["ref"]
        assert call("POST", path + "confirm", body)["ref"] == ref
        for _ in range(50):
            row = call("GET", "grievances/" + ref)
            if expected in [a["kind"] for a in row["actions"]]:
                print(category, ref, row["state"], flush=True)
                return {
                    k: row[k]
                    for k in (
                        "ref",
                        "state",
                        "actions",
                        "trace",
                        "category",
                        "version",
                        "restricted",
                        "zone",
                    )
                }
            time.sleep(1)
        raise RuntimeError((ref, row["state"], [a["kind"] for a in row["actions"]]))

    def queue(ref):
        return next(r for r in call("GET", "officer/queue") if r["ref"] == ref)

    def passport(ref):
        return call("GET", "officer/" + ref + "/passport")

    login("citizen")
    routine = create("receipt", "digital receipt", "verified_mock_completion")
    assert routine["state"] == "RESOLVED"
    assert sum(a["kind"] == "digital_receipt" for a in routine["actions"]) == 1
    closed = call(
        "POST",
        "grievances/" + routine["ref"] + "/confirm-resolution",
        intent(routine["version"]),
    )
    assert closed["state"] == "CLOSED"
    sensitive = create("harassment", "Threat reported", "review_required")
    assert sensitive["state"] == "HUMAN_REVIEW" and sensitive["restricted"]
    assert {a["kind"] for a in sensitive["actions"]}.isdisjoint(
        {"work_order", "verified_mock_completion"}
    )
    desc = "water pipe burst near market square"
    anchor = create("water", desc, "work_order")
    duplicate = create("water", desc, "possible_duplicate")
    login("officer")
    assert all(r["ref"] != sensitive["ref"] for r in call("GET", "officer/queue"))
    before = queue(duplicate["ref"])
    assert not before["incident"] and before["duplicate"]["anchor"] == anchor["ref"]
    call("POST", "officer/" + duplicate["ref"] + "/link", intent(before["version"]))
    after = queue(duplicate["ref"])
    assert after["incident"] == queue(anchor["ref"])["incident"] and after["incident"]
    assert set(after["duplicate"]["related"]) == {anchor["ref"], duplicate["ref"]}
    records = passport(routine["ref"])
    ai = next(r for r in records if r["run"])
    assert ai["actor"] == "AI_SYSTEM"
    assert next(
        a["id"] for a in routine["actions"] if a["kind"] == "digital_receipt"
    ) == next(r["receipt"] for r in records if r["reason"] == "digital_receipt")
    login("reviewer")
    assert queue(sensitive["ref"])["state"] == "HUMAN_REVIEW"
    lf = httpx.Client(
        base_url=env["LANGFUSE_HOST"] + "/api/public/",
        auth=(env["LANGFUSE_PUBLIC_KEY"], env["LANGFUSE_SECRET_KEY"]),
    )
    trace = lf.get("traces/" + routine["trace"]).raise_for_status().json()
    assert (
        trace["metadata"]["run"] == ai["run"]
        and trace["output"]["decision"] == ai["outcome"]
        and trace["output"]["branches"] == ai["branches"]
    )
    assert trace["input"]["ref"] == routine["ref"]
    spans = sorted(s["name"] for s in trace["observations"])
    assert {*ai["branches"], "policy", "pii_check"} <= set(spans)
    return dict(
        routine=routine,
        closed=closed["state"],
        sensitive=sensitive,
        anchor=anchor,
        duplicate=duplicate,
        match=after["duplicate"],
        approved=after["state"],
        passport=records,
        ai=ai,
        spans=spans,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8752)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = capture(dotenv_values(args.env), args.port)
    args.output.write_text(json.dumps(result, indent=2))
