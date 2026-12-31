import os
import time
import uuid

import httpx
from dotenv import load_dotenv

load_dotenv()
client = httpx.Client(base_url="http://127.0.0.1:8741/api/v1/", timeout=15)


def post(path, **data):
    r = client.post(path, json=data)
    r.raise_for_status()
    return r.json()


def login(account):
    client.headers["Authorization"] = (
        "Bearer "
        + post("auth", account=account, password=os.environ["DEMO_PASSWORD"])["token"]
    )


def report(desc, code):
    chat = post("intake/sessions")["chat"]
    p = "intake/sessions/" + chat + "/"
    r = client.put(
        p + "draft",
        json=dict(
            description=desc,
            category=code,
            zone="Nanded",
            urgency="normal",
            affected=2,
            version=0,
        ),
    )
    r.raise_for_status()
    op = dict(version=1, operation=str(uuid.uuid4()), confirm=True)
    result = post(p + "confirm", **op)
    assert post(p + "confirm", **op) == result
    return result["ref"]


if __name__ == "__main__":
    login("second")
    ref = report("wrong department", "C028")
    for _ in range(18):
        c = client.get("grievances/" + ref).json()
        print(c["state"], [a["kind"] for a in c["actions"]], flush=True)
        if c["state"] == "RESOLVED":
            break
        time.sleep(2)
