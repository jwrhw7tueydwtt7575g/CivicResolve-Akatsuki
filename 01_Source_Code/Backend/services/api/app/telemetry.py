"""Convert the graph's allowlisted trace and span events to OTLP/HTTP JSON."""

import json
import os
from datetime import datetime
from uuid import UUID, uuid4

import httpx


def public_demo(c):
    return (
        os.getenv("MODE") == "development"
        and os.getenv("LANGFUSE_PUBLIC_DEMO") == "1"
        and c.owner == "citizen"
        and c.pack == "df7fe9183b4e070bb0fc5a379c1778372bf46cf27e6ed75ed34862a207544880"
        and c.details["description"]
        in {"digital receipt", "Threat reported", "water pipe burst near market square"}
    )


def public_trace_url(trace):
    host = (
        os.getenv("LANGFUSE_PUBLIC_BASE_URL")
        or os.getenv("LANGFUSE_BASE_URL")
        or os.getenv("LANGFUSE_HOST", "")
    ).rstrip("/")
    project = os.getenv("LANGFUSE_PROJECT_ID", "")
    if not host or not project:
        return None
    return f"{host}/project/{project}/traces/{trace}"


async def export_intake(
    *,
    trace,
    chat,
    model,
    confidence,
    reason,
    language,
    category,
    zone,
    missing,
):
    host = (os.getenv("LANGFUSE_BASE_URL") or os.getenv("LANGFUSE_HOST", "")).rstrip(
        "/"
    )
    pub = os.getenv("LANGFUSE_PUBLIC_KEY")
    sec = os.getenv("LANGFUSE_SECRET_KEY")
    if not (host and pub and sec):
        return
    now = datetime.now().astimezone().isoformat()
    trace_id = UUID(trace).hex
    span_id = UUID(chat).hex[:16]
    output = json.dumps(
        {
            "model": model,
            "confidence": confidence,
            "reason": reason,
            "category": category,
            "zone": zone,
            "missing": missing,
        }
    )
    if not (host.endswith(".langfuse.com") or os.getenv("LANGFUSE_OTLP") == "1"):
        events = [
            {
                "id": span_id,
                "timestamp": now,
                "type": "span-create",
                "body": {
                    "id": span_id,
                    "traceId": trace,
                    "name": "intake",
                    "startTime": now,
                    "endTime": now,
                    "input": {"language": language},
                    "output": json.loads(output),
                    "metadata": {
                        "actor": "AI_SYSTEM",
                        "model": model,
                        "confidence": confidence,
                    },
                },
            }
        ]
        async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
            response = await client.post(
                host + "/api/public/ingestion",
                auth=(pub, sec),
                json={"batch": events},
            )
            response.raise_for_status()
        return
    body = dict(
        resourceSpans=[
            dict(
                resource=dict(attributes=attributes({"service.name": "civicresolve"})),
                scopeSpans=[
                    dict(
                        scope=dict(name="civicresolve.intake"),
                        spans=[
                            dict(
                                traceId=trace_id,
                                spanId=span_id,
                                name="intake",
                                kind=1,
                                startTimeUnixNano=nanos(now),
                                endTimeUnixNano=nanos(now),
                                attributes=attributes(
                                    {
                                        "langfuse.trace.name": "civicresolve-intake",
                                        "langfuse.observation.type": "span",
                                        "langfuse.observation.input": json.dumps(
                                            {"language": language}
                                        ),
                                        "langfuse.observation.output": output,
                                        "langfuse.observation.metadata.actor": "AI_SYSTEM",
                                        "langfuse.observation.metadata.source_trace": trace,
                                    }
                                ),
                                status=dict(code=1),
                            )
                        ],
                    )
                ],
            )
        ]
    )
    await send_otlp(host, pub, sec, body)


def nanos(value):
    instant = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return str(int(instant.timestamp()) * 10**9 + instant.microsecond * 1000)


def attributes(fields):
    return [
        dict(
            key=k,
            value={"boolValue": v}
            if isinstance(v, bool)
            else {"stringValue": v if isinstance(v, str) else json.dumps(v)},
        )
        for k, v in fields.items()
        if v is not None
    ]


def otlp(trace, children, *, public=False):
    trace_id = UUID(trace["id"]).hex
    parent = UUID(trace["metadata"]["run"]).hex[:16]

    def span(data, root=False):
        attrs = {
            "langfuse.observation.input": data.get("input"),
            "langfuse.observation.output": data["output"],
            "langfuse.observation.type": "retriever"
            if data["name"] == "retrieval"
            else "span",
            **{
                "langfuse.observation.metadata." + k: v
                for k, v in data["metadata"].items()
            },
        }
        if root:
            attrs["langfuse.trace.name"] = data["name"]
            attrs["langfuse.observation.metadata.source_trace"] = trace["id"]
            if public:
                attrs["langfuse.trace.public"] = True
        return dict(
            traceId=trace_id,
            spanId=parent if root else UUID(data["id"]).hex[:16],
            **({} if root else dict(parentSpanId=parent)),
            name=data["name"],
            kind=1,
            startTimeUnixNano=nanos(data["startTime"]),
            endTimeUnixNano=nanos(data["endTime"]),
            attributes=attributes(attrs),
            status=dict(code=2 if data.get("level") == "ERROR" else 1),
        )

    root = dict(
        trace,
        startTime=min(s["startTime"] for s in children),
        endTime=max(s["endTime"] for s in children),
    )
    spans = [span(root, True)] + [span(s) for s in children]
    return dict(
        resourceSpans=[
            dict(
                resource=dict(attributes=attributes({"service.name": "civicresolve"})),
                scopeSpans=[dict(scope=dict(name="civicresolve.triage"), spans=spans)],
            )
        ]
    )


async def send_otlp(host, project, secret, body):
    headers = {
        "Authorization": "Bearer " + secret,
        "langfuse-project-id": project,
        "x-langfuse-ingestion-version": "4",
    }
    async with httpx.AsyncClient(timeout=6, trust_env=False) as client:
        r = await client.post(
            host + "/api/public/otel/v1/traces", headers=headers, json=body
        )
        r.raise_for_status()
        if r.content and int(
            r.json().get("partialSuccess", {}).get("rejectedSpans", 0)
        ):
            raise ValueError("Rejected spans")


async def export_action(
    *,
    trace,
    ref,
    name,
    event,
    outcome,
    provider,
    detail=None,
):
    """Export a single webhook/notification action into the existing case trace."""
    host = (os.getenv("LANGFUSE_BASE_URL") or os.getenv("LANGFUSE_HOST", "")).rstrip(
        "/"
    )
    pub = os.getenv("LANGFUSE_PUBLIC_KEY")
    sec = os.getenv("LANGFUSE_SECRET_KEY")
    if not (host and pub and sec):
        return
    now = datetime.now().astimezone().isoformat()
    # A case can produce multiple deliveries and retries on the same trace.
    event_id = uuid4().hex
    span_id = event_id[:16]
    output = json.dumps(
        {
            "ref": ref,
            "event": event,
            "outcome": outcome,
            "provider": provider,
            "detail": detail,
        }
    )
    if not (host.endswith(".langfuse.com") or os.getenv("LANGFUSE_OTLP") == "1"):
        body = {
            "batch": [
                {
                    "id": event_id,
                    "timestamp": now,
                    "type": "span-create",
                    "body": {
                        "id": span_id,
                        "traceId": trace,
                        "name": name,
                        "startTime": now,
                        "endTime": now,
                        "input": {"event": event, "provider": provider},
                        "output": json.loads(output),
                        "metadata": {
                            "actor": "AI_SYSTEM",
                            "action": "webhook_or_notification",
                        },
                    },
                }
            ]
        }
        async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
            response = await client.post(
                host + "/api/public/ingestion",
                auth=(pub, sec),
                json=body,
            )
            response.raise_for_status()
        return
    otlp_body = {
        "resourceSpans": [
            {
                "resource": {
                    "attributes": attributes({"service.name": "civicresolve"})
                },
                "scopeSpans": [
                    {
                        "scope": {"name": "civicresolve.action"},
                        "spans": [
                            {
                                "traceId": UUID(trace).hex,
                                "spanId": span_id,
                                "name": name,
                                "kind": 1,
                                "startTimeUnixNano": nanos(now),
                                "endTimeUnixNano": nanos(now),
                                "attributes": attributes(
                                    {
                                        "langfuse.observation.type": "tool",
                                        "langfuse.observation.input": json.dumps(
                                            {"event": event, "provider": provider}
                                        ),
                                        "langfuse.observation.output": output,
                                        "langfuse.observation.metadata.actor": "AI_SYSTEM",
                                        "langfuse.observation.metadata.source_trace": trace,
                                    }
                                ),
                                "status": {
                                    "code": 1 if outcome in {"delivered", "sent"} else 2
                                },
                            }
                        ],
                    }
                ],
            }
        ]
    }
    await send_otlp(host, pub, sec, otlp_body)
