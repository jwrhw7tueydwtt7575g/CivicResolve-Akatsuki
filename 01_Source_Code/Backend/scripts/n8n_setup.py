"""Publish the versioned local CivicResolve workflow and test it without sending mail."""

import hashlib
import hmac
import json
import os
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
BASE = "http://127.0.0.1:5678"


def publish(client, spec):
    nodes = {node["id"] for node in spec["nodes"]}
    response = client.get("workflows", params={"name": spec["name"]}).raise_for_status()
    matches = [w for w in response.json()["data"] if w["name"] == spec["name"]]
    if not matches:
        workflow = client.post("workflows", json=spec).raise_for_status().json()
    else:
        workflow = matches[0]
        if len(matches) != 1 or nodes != {node["id"] for node in workflow["nodes"]}:
            raise SystemExit("Conflicting workflow. Review the local n8n dashboard.")
        if any(workflow.get(k) != v for k, v in spec.items() if k != "settings") or any(
            workflow["settings"].get(k) != v for k, v in spec["settings"].items()
        ):
            workflow = (
                client.put("workflows/" + workflow["id"], json=spec)
                .raise_for_status()
                .json()
            )
    path = "workflows/" + workflow["id"]
    if not workflow["active"] or workflow.get("activeVersionId") != workflow.get(
        "versionId"
    ):
        client.post(path + "/activate", json={}).raise_for_status()
    print(BASE + "/workflow/" + workflow["id"])


def probe():
    secret = os.getenv("NOTIFY_WEBHOOK_SECRET") or os.environ["JWT_KEY"]
    body = {"probe": "civic-notify"}
    signature = (
        "sha256="
        + hmac.new(
            secret.encode(), json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    with httpx.Client(timeout=12, trust_env=False) as client:
        url = BASE + "/webhook/civic-notify"
        for _ in range(12):
            rejected = client.post(url, json=body)
            if rejected.status_code != 404:
                break
            time.sleep(0.5)
        if rejected.status_code != 403:
            raise SystemExit(
                f"Unsigned check returned {rejected.status_code}, expected 403"
            )
        result = client.post(url, json=body, headers={"X-Civic-Signature": signature})
        if result.status_code != 200 or result.json() != {
            "delivered": False,
            "probe": True,
        }:
            raise SystemExit(f"Signed probe failed (HTTP {result.status_code})")
        print("Unsigned rejected (403), signed probe accepted (200), no mail sent.")


def main():
    load_dotenv(ROOT / ".env")
    with httpx.Client(base_url=BASE, trust_env=False, timeout=3) as health:
        for _ in range(60):
            try:
                if health.get("/healthz/readiness").is_success:
                    break
            except httpx.TransportError:
                pass
            time.sleep(1)
        else:
            raise SystemExit("n8n did not become ready.")
    if not os.getenv("N8N_API_KEY"):
        raise SystemExit(
            "Configure N8N_API_KEY in .env after setting up http://127.0.0.1:5678/"
        )
    spec = json.loads((ROOT.parent / "Other_Files/infra/civic-notify.json").read_text())
    with httpx.Client(
        base_url=BASE + "/api/v1/",
        headers={"X-N8N-API-KEY": os.environ["N8N_API_KEY"]},
        timeout=12,
        trust_env=False,
    ) as client:
        publish(client, spec)
    probe()


if __name__ == "__main__":
    main()
