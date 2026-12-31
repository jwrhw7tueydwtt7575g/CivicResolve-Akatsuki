"""Read the participant format. Do not persist sample routing addresses."""

import csv
import hashlib
import io
import re
from datetime import date, datetime
from zoneinfo import ZoneInfo

from .db import Category, History, uid


def unpack(folder):
    digest = hashlib.sha256()

    def rows(name, required):
        data = (folder / (name + ".csv")).read_bytes()
        digest.update(len(data).to_bytes(8, "big") + data)
        reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
        if not reader.fieldnames or not set(required.split()) <= set(reader.fieldnames):
            raise ValueError(f"{name} missing columns")
        for n, r in enumerate(reader, 2):
            line = f"{name}:{n}"
            if None in r or any(
                not r[k] or not r[k].strip()
                for k in required.split()
                if k != "resolution_date"
            ):
                raise ValueError(line + " missing field")
            yield r, line

    def flag(v):
        if v not in ("True", "False"):
            raise ValueError(line + " invalid boolean")
        return v == "True"

    depts, cats, hist, departments, policies = {}, {}, {}, {}, {}
    for r, line in rows(
        "department_directory",
        "department_id department_name jurisdiction_type jurisdiction_mapping is_real_contact",
    ):
        d = r["department_id"]
        prefix, _, zones = r["jurisdiction_mapping"].partition(": ")
        zones = zones.split("; ")
        if (
            not re.fullmatch(r"D\d{3}", d)
            or d in departments
            or flag(r["is_real_contact"])
            or r["jurisdiction_type"] != "District-wide"
            or prefix != f"All {len(zones)} sample talukas"
            or len(set(zones)) != len(zones)
            or not all(z.isalpha() for z in zones)
        ):
            raise ValueError(line + " invalid jurisdiction")
        departments[d] = (zones, r["department_name"])
        for z in zones:
            depts[d, z] = uid()
    for r, line in rows(
        "grievance_category_master",
        "category_id category subcategory responsible_department_id responsible_department default_assignee default_priority sla_days sensitive identity_hiding auto_resolution_allowed",
    ):
        c, d = r["category_id"], r["responsible_department_id"]
        s, h, a = [
            flag(r[k])
            for k in ("sensitive", "identity_hiding", "auto_resolution_allowed")
        ]
        days = r["sla_days"]
        if (
            not re.fullmatch(r"C\d{3}", c)
            or c in policies
            or d not in departments
            or departments[d][1] != r["responsible_department"]
            or not days.isdecimal()
            or not 1 <= int(days) <= 365
            or ((s or h) and a)
        ):
            raise ValueError(line + " invalid policy")
        policies[c] = r
        for z in departments[d][0]:
            cats[c, z] = Category(
                id=uid(),
                department=depts[d, z],
                code=c,
                sensitive=s,
                hidden=h,
                eligible=a,
                hours=int(days) * 24,
                policy_data={
                    "version": "V1",
                    "department_id": d,
                    "review": s or h or not a,
                    "questions": {},
                    "evidence": "original",
                    "windows": [24, 12],
                    **{
                        k: r[k]
                        for k in (
                            "category",
                            "subcategory",
                            "responsible_department",
                            "default_assignee",
                            "default_priority",
                        )
                    },
                },
            )
    for r, line in rows(
        "mock_grievance_history",
        "grievance_id complaint_text category_id category subcategory department_id broad_location_taluka broad_location_locality submission_date resolution_date status sla_days sensitive identity_hiding ai_auto_closed data_origin",
    ):
        k, c, z = r["grievance_id"], r["category_id"], r["broad_location_taluka"]
        if (
            (c, z) not in cats
            or k in hist
            or not re.fullmatch(r"GRV-\d+", k)
            or r["data_origin"] != "SYNTHETIC_DEMO"
            or policies[c]["responsible_department_id"] != r["department_id"]
            or any(
                r[key] != policies[c][key]
                for key in (
                    "category",
                    "subcategory",
                    "sla_days",
                    "sensitive",
                    "identity_hiding",
                )
            )
        ):
            raise ValueError(line + " invalid history join")
        if flag(r["ai_auto_closed"]) and not cats[c, z].eligible:
            raise ValueError(line + " unsafe history")
        try:
            opened = date.fromisoformat(r["submission_date"])
            end = (
                date.fromisoformat(r["resolution_date"])
                if r["resolution_date"]
                else None
            )
        except ValueError:
            raise ValueError(line + " invalid date") from None
        if (end and end < opened) or bool(end) != (
            r["status"] in ("Resolved", "Closed")
        ):
            raise ValueError(line + " inconsistent outcome")
        resolution_text = (r.get("resolution_text") or "").strip()
        outcome = dict(status=r["status"], resolved=r["resolution_date"])
        if resolution_text:
            outcome["resolution_text"] = resolution_text
        hist[k] = History(
            category=cats[c, z].id,
            source=k,
            opened=datetime.combine(
                opened, datetime.min.time(), ZoneInfo("Asia/Kolkata")
            ),
            description=r["complaint_text"].replace(
                r["broad_location_locality"], "[LOCALITY]"
            ),
            outcome=outcome,
        )
    if not hist or not cats:
        raise ValueError("empty pack")
    return digest.hexdigest(), depts, cats, hist
