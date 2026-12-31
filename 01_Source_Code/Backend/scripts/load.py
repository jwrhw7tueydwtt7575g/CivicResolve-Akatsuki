"""Exercise an isolated local synthetic stack on port 8742."""

import asyncio
import math
import os
import statistics
import time
import uuid

import httpx
from dotenv import load_dotenv

load_dotenv()


def stats(values):
    return dict(
        p50_ms=round(statistics.median(values) * 1000, 2),
        p95_ms=round(sorted(values)[math.ceil(len(values) * 0.95) - 1] * 1000, 2),
    )


async def main():
    async with httpx.AsyncClient(
        base_url="http://127.0.0.1:8742/api/v1/", timeout=20
    ) as cl:
        login = (
            (
                await cl.post(
                    "auth",
                    json=dict(account="second", password=os.environ["DEMO_PASSWORD"]),
                )
            )
            .raise_for_status()
            .json()
        )
        cl.headers["Authorization"] = "Bearer " + login["token"]
        zones = sorted(
            {
                i["zone"]
                for i in (await cl.get("catalog")).json()["items"]
                if i["code"] == "C004"
            }
        )
        assert len(zones) == 16

        async def post(url, **data):
            return (await cl.post(url, json=data)).raise_for_status().json()

        async def report(zone):
            id = (await post("intake/sessions"))["chat"]
            path = f"intake/sessions/{id}/"
            start = time.perf_counter()
            d = await post(
                path + "messages",
                text=f"Water unavailable in {zone} normal 6 people",
                version=0,
            )
            elapsed = time.perf_counter() - start
            assert not d["draft"].get("missing"), d["draft"].get("missing")
            payload = dict(confirm=True, operation=str(uuid.uuid4()), version=1)
            a, b = await asyncio.gather(
                post(path + "confirm", **payload), post(path + "confirm", **payload)
            )
            assert a == b
            return a["ref"], elapsed, time.perf_counter() - start

        cold = await report(zones[0])
        start = time.perf_counter()
        rows = await asyncio.gather(*(report(z) for z in zones[1:13]))
        deadline = start + 50
        refs = {r[0] for r in rows}
        assert len(refs) == 12
        depths = []
        while time.perf_counter() < deadline:
            statuses = (await cl.get("grievances")).raise_for_status().json()
            assert len(statuses) == 13
            metrics = (await cl.get("http://127.0.0.1:8742/metrics")).text
            depths.append(
                sum(
                    float(line.split()[-1])
                    for line in metrics.splitlines()
                    if line.startswith('civic_outbox{state="pending"')
                    or line.startswith('civic_outbox{state="leased"')
                )
            )
            if not depths[-1] and all(r["state"] == "ASSIGNED" for r in statuses):
                break
            await asyncio.sleep(0.5)
        took = time.perf_counter() - start
        print(
            dict(
                cold_message_ms=round(cold[1] * 1000, 2),
                message=stats([r[1] for r in rows]),
                through_confirmation=stats([r[2] for r in rows]),
                seconds=took,
                peak_sampled=max(depths),
                cases_per_second=12 / took,
            ),
            flush=True,
        )
        for ref in refs:
            actions = (await cl.get("grievances/" + ref)).json()["actions"]
            assert [a["kind"] for a in actions].count("mock_ack") == 1


if __name__ == "__main__":
    asyncio.run(main())
