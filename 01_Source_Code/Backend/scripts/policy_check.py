"""Independent CSV reference calculation against the service, without DB writes."""

import csv
import json
from datetime import date, timedelta
from pathlib import Path

from services.api.app.policy_pack import evaluate, load


def verify(version):
    def read(name):
        with (Path("HackFusion_Policy_Updates") / version / (name + ".csv")).open(
            encoding="utf-8-sig"
        ) as f:
            yield from csv.DictReader(f)

    _, _, cats = load(version)
    master = {r["category_id"]: r for r in read("grievance_category_master")}
    overrides = {(r["category_id"], r["taluka"]): r for r in read("local_rules")}
    fields = {r["field_id"]: r for r in read("fields")}

    def ok(name, v):
        t = fields[name]["type"]
        x = fields[name]["constraint"]
        if t == "text":
            return isinstance(v, str) and bool(v.strip())
        if t == "boolean":
            return v is False or v is True
        if t == "enum":
            return v in x.split("|")
        a, b = x.split("..")
        return type(v) is int and int(a) <= v <= int(b)

    counts = {"NEW": 0, "OPEN": 0}
    for r in read("policy_cases"):
        key = (r["category_id"], r["taluka"])
        m = master[key[0]]
        o = overrides.get(key, {})
        protected = "True" in (m["sensitive"], m["identity_hiding"])
        answers = json.loads(r["answers_json"])
        start = date.fromisoformat(r["submitted_on"])
        expected = dict(
            dept=o.get("department_id", m["responsible_department_id"]),
            due=start + timedelta(days=int(o.get("sla_days", m["sla_days"]))),
            review=protected
            or m["auto_resolution_allowed"] == "False"
            or o.get("require_review") == "True",
            protected=protected,
            missing=[
                f
                for f in m["required_fields"].split("|")
                if f and not ok(f, answers.get(f))
            ],
            evidence=m.get("evidence_mode", "original"),
            windows=[int(n) for n in m.get("escalation_hours", "24|12").split("|")],
        )
        if evaluate(cats[key], start, answers) != expected:
            raise AssertionError(r["test_id"])
        counts[r["state"]] += 1
    assert sum(counts.values()) == 8000
    return counts


if __name__ == "__main__":
    print(json.dumps({v: verify(v) for v in ("V2", "V3", "V4")}))
