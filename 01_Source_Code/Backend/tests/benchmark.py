import asyncio
import json
import resource
import statistics
import time

from test_api import client as client
from test_api import create

from services.api.app.graph import NODES, read, run_graph


async def test_benchmark(client):
    case = await create(client)

    async def io(name, c):
        await asyncio.sleep(0.01)
        return await read(name, c)

    for reader in (read, io):
        for parallel in (False, True):
            timings = []
            overlaps = 0
            errors = 0
            cpu = time.process_time()
            for _ in range(20):
                start = time.perf_counter()
                r = await run_graph(case["ref"], 1, parallel, reader, persist=False)
                timings.append((time.perf_counter() - start) * 1000)
                overlaps += int(r["duplicate"]["start"] < r["retrieval"]["end"])
                errors += int(any(not r[n]["ok"] for n in NODES))
            print(
                json.dumps(
                    dict(
                        reader=reader.__name__,
                        parallel=parallel,
                        overlap=overlaps,
                        errors=errors,
                        p50=statistics.median(timings),
                        p95=sorted(timings)[18],
                        per_second=20000 / sum(timings),
                        cpu=time.process_time() - cpu,
                        rss_kb=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                    )
                )
            )
