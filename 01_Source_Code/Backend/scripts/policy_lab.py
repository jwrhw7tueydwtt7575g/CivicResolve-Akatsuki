"""Run a fresh judging stack. Does not read the developer's application DB."""

import asyncio
import os
import secrets
import socket
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


async def seed():
    from uuid import uuid4

    from services.api.app.db import Chat, User, engine, sessions, uid
    from services.api.app.domain import Confirm, Draft, current, edit, submit
    from services.api.app.importer import activate

    await activate(Path("Datasets"), seed=True)
    from services.api.app.news import seed_demo

    async with sessions.begin() as db:
        await seed_demo(db)
    async with sessions.begin() as db:
        u = await db.get(User, "citizen")
        for d in ("D021", "D022", "D005", "D002", "D001"):
            for role in ("officer", "reviewer", "supervisor", "department_head"):
                db.add(
                    User(
                        id=f"{role}_{d.lower()}",
                        role=role,
                        dept=d,
                        zone=None if role == "department_head" else "Nanded",
                        password=u.password,
                    )
                )
        for i, (code, problem) in enumerate(
            [
                ("C001", "Pothole near the market"),
                (
                    "C003",
                    "Burst water pipeline near the junction. Road damaged. Streetlight broken.",
                ),
                ("C004", "पाणी येत नाही"),
            ]
        ):
            chat = Chat(id=uid(), pack=await current(db), owner=u.id)
            db.add(chat)
            await db.flush()
            await edit(
                db,
                u,
                chat,
                Draft(
                    description=problem,
                    category=code,
                    zone="Nanded",
                    urgency="normal",
                    affected=5,
                    version=0,
                    lat=19.15 + i * 0.005,
                    lon=77.31 + i * 0.005,
                    location_precision="pin",
                ),
            )
            await submit(
                db, u, chat, Confirm(operation=uuid4(), version=1, confirm=True)
            )
    await engine.dispose()


async def worker(processes):
    from services.api.app.actions import execute, reserve, scan
    from services.api.app.notification import (
        deliver_notification,
        reserve_notifications,
    )

    while True:
        if any(p.poll() is not None for p in processes):
            raise RuntimeError("Lab service exited")
        for _ in range(10):
            for key in await reserve():
                await execute(key)
            for key in await reserve_notifications():
                await deliver_notification(key)
            await asyncio.sleep(1)
        await scan()


def main():
    from scripts.judge_demo import configure

    web_port = int(os.getenv("LAB_WEB_PORT", "4180"))
    api_port = int(os.getenv("LAB_API_PORT", "8750"))
    for port in (web_port, api_port):
        with socket.socket() as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("127.0.0.1", port))
    with TemporaryDirectory() as folder:
        configure(folder, monitor=Path(".env.judges").exists())
        os.environ.update(
            POLICY_LAB="1",
            PORT=str(web_port),
            SITE_API_PORT=str(api_port),
            SITE_INBOX=folder + "/site.db",
            ORCH_LLM_URL="",
            DEMO_PASSWORD=secrets.token_urlsafe(12),
        )
        if os.getenv("LAB_LOCAL_TRACES") == "1":
            from dotenv import dotenv_values

            env = dotenv_values(".env")
            os.environ.update(
                LANGFUSE_HOST="http://127.0.0.1:3090",
                LANGFUSE_PUBLIC_KEY=env.get("LANGFUSE_PUBLIC_KEY") or "",
                LANGFUSE_SECRET_KEY=env.get("LANGFUSE_SECRET_KEY") or "",
                LANGFUSE_PUBLIC_DEMO="0",
                LANGFUSE_OTLP="0",
            )
        if not Path("../Frontend/apps/desktop/dist/index.html").exists():
            raise SystemExit("Build desktop first")
        subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
        asyncio.run(seed())
        processes = []
        try:
            processes.append(
                subprocess.Popen(
                    [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "services.api.app.main:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        str(api_port),
                        "--no-access-log",
                    ]
                )
            )
            processes.append(
                subprocess.Popen(["node", "../Frontend/apps/site/server.mjs"])
            )
            target = Path(
                ".cache/policy-login"
                if web_port == 4180
                else f".cache/policy-login-{web_port}"
            )
            target.parent.mkdir(exist_ok=True)
            with os.fdopen(
                os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w"
            ) as f:
                f.write(os.environ["DEMO_PASSWORD"] + "\n")
            print(
                f"http://127.0.0.1:{web_port}/app/ • accounts admin, citizen, officer_d021, reviewer_d021 • password in {target}",
                flush=True,
            )
            asyncio.run(worker(processes))
        finally:
            for p in processes:
                p.terminate()
            for p in processes:
                p.wait()


if __name__ == "__main__":
    main()
