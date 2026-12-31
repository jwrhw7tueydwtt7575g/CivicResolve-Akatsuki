import asyncio
import logging
import os

from celery import Celery
from dotenv import load_dotenv

from services.api.app.actions import deliver, reserve, scan
from services.api.app.db import engine
from services.api.app.notification import (
    deliver_notification,
    reserve_notifications,
)

log = logging.getLogger("civic.worker")

load_dotenv()
app = Celery("civic", broker=os.environ["REDIS_URL"])
app.conf.update(
    task_routes={
        f"services.worker.tasks.{name}": {"queue": queue}
        for name, queue in {
            "pump": "maintenance",
            "notification_pump": "maintenance",
            "check": "sla",
            "send": "dispatch",
            "notify": "dispatch",
            "index": "indexing",
        }.items()
    },
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_time_limit=55,
    beat_schedule={
        "outbox": {"task": "services.worker.tasks.pump", "schedule": 2.0},
        "notifications": {
            "task": "services.worker.tasks.notification_pump",
            "schedule": 2.0,
        },
        "deadline": {"task": "services.worker.tasks.check", "schedule": 60.0},
    },
)


def run(coro):
    async def wrapper():
        try:
            return await coro
        finally:
            await engine.dispose()

    return asyncio.run(wrapper())


@app.task
def pump():
    ids = run(reserve())
    if ids:
        log.info("pump reserved=%d", len(ids))
    for id in ids:
        send.delay(id)


@app.task
def send(id):
    run(deliver(id))


@app.task
def notification_pump():
    ids = run(reserve_notifications())
    for id in ids:
        notify.delay(id)


@app.task
def notify(id):
    run(deliver_notification(id))


@app.task
def check():
    run(scan())


@app.task
def index():
    from services.api.app.retrieval import reindex

    run(reindex())
