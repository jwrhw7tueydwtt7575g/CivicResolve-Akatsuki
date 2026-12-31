"""Generate a shareable offline page from a reviewed synthetic trace."""

import json
from datetime import datetime
from html import escape
from pathlib import Path

rows = json.loads(Path("../../02_Documentation/Additional/demo-trace.json").read_text())
output = """<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CivicResolve · Trace</title>
<style>
body{max-width:820px;margin:5vw auto;padding:20px;background:#f6f9f7;color:#153239;font:16px/1.55 system-ui}
main{border:1px solid #d5e5df;background:white;padding:22px;border-radius:21px}
small{font-size:13px;color:#236457;letter-spacing:.06em}h1{font-size:36px;line-height:1.1;letter-spacing:-.04em}
summary{cursor:pointer;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
details{padding:13px 0;border-bottom:1px solid #dce4df}time{color:#536865;font-variant-numeric:tabular-nums;width:78px}
b{color:#076556;font-weight:600;margin-left:auto}code{overflow-wrap:anywhere}
</style><small>CIVICRESOLVE &nbsp; / &nbsp; LOCAL DEMO</small>
<h1>From confirmation to dispute</h1>
<p>Recorded worker and API events for a synthetic routing correction. Times are relative to the first event. Select an event for its UTC timestamp.</p>
<main>"""
start = datetime.fromisoformat(rows[0]["timestamp"])
for row in rows:
    dt = datetime.fromisoformat(row["timestamp"])
    label = escape(row["stage"].replace(".", " · "))
    value = escape(
        " · ".join(
            row[k] for k in ("node", "operation", "decision", "status") if row.get(k)
        ).replace("_", " ")
    )
    output += f"<details><summary><time>+{(dt - start).total_seconds():.3f}s</time>{label}<b>{value}</b></summary><code>{dt.isoformat()}</code></details>"
output += "</main><p>Trace ID <code>" + escape(rows[0]["trace"]) + "</code></p></html>"
Path("../../02_Documentation/Additional/trace.html").write_text(output)
