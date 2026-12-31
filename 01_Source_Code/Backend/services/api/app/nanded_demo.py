"""Small public development policy. Contains no challenge records or real contacts."""

import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from . import news
from .advisories import seed_demo
from .db import engine, sessions
from .importer import FIX, activate
from .regions import ZONE_ALIASES


async def activate_demo():
    if os.getenv("MODE") != "development":
        raise ValueError("development only")
    departments = ["department,zone"]
    categories = ["category,department,zone,sensitive,hidden,eligible,sla_hours"]
    services = json.loads((FIX / "nanded-services.json").read_text())
    for zone in sorted(ZONE_ALIASES):
        for department in sorted({row["department"] for row in services.values()}):
            departments.append(f"{department},{zone}")
        for code, row in services.items():
            flags = ",".join(str(row[flag]).lower() for flag in ("sensitive", "hidden"))
            categories.append(
                f"{code},{row['department']},{zone},{flags},false,{row['hours']}"
            )
    with TemporaryDirectory() as temp:
        folder = Path(temp)
        (folder / "department_directory.csv").write_text("\n".join(departments) + "\n")
        (folder / "grievance_category_master.csv").write_text(
            "\n".join(categories) + "\n"
        )
        (folder / "mock_grievance_history.csv").write_text(
            "id,category,zone,opened,description\n"
        )
        (folder / "labels.json").write_text(
            json.dumps({code: row["label"] for code, row in services.items()})
        )
        await activate(folder, seed=True)


async def run():
    try:
        await activate_demo()
        await seed_demo()
        async with sessions.begin() as db:
            await news.seed_demo(db)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run())
