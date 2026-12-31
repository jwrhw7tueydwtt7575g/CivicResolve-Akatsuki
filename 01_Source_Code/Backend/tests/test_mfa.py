import asyncio
from datetime import timedelta

import jwt
import pytest
from test_api import client as client

from services.api.app.api import key
from services.api.app.db import now

CODE = "043182"


def enable(monkeypatch):
    monkeypatch.setenv("MFA_ENABLED", "1")
    monkeypatch.setenv("MFA_DEMO_CODE", CODE)


async def start(client, account="officer", password="test"):
    return await client.post("auth", json=dict(account=account, password=password))


async def finish(client, challenge, code=CODE):
    return await client.post("auth/mfa", json=dict(challenge=challenge, code=code))


async def test_default_contract_and_citizen_exemption(client, monkeypatch):
    session = (await start(client)).json()
    assert set(session) == {"account", "role", "dept", "zone", "token"}
    assert (await finish(client, session["token"])).status_code == 404
    enable(monkeypatch)
    assert "token" in (await start(client, "citizen")).json()
    assert (
        "token"
        in (
            await client.post(
                "signup",
                json=dict(account="resident_mfa_test", password="a test passphrase"),
            )
        ).json()
    )
    assert (await start(client, password="wrong")).status_code == 401
    assert (await finish(client, session["token"])).status_code == 401
    assert (
        await client.get(
            "catalog", headers={"Authorization": "Bearer " + session["token"]}
        )
    ).status_code == 401


async def test_staff_verification_and_audience(client, monkeypatch):
    enable(monkeypatch)
    for account in (
        "officer",
        "supervisor",
        "reviewer",
        "utilities_head",
        "district",
        "central_leader",
        "admin",
    ):
        body = (await start(client, account)).raise_for_status().json()
        assert set(body) == {"mfa_required", "challenge"} and body["mfa_required"]
    challenge = body["challenge"]
    claims = jwt.decode(challenge, key(), algorithms=["HS256"], audience="civic-mfa")
    assert 295 <= claims["exp"] - now().timestamp() <= 300
    assert (
        await client.get("catalog", headers={"Authorization": "Bearer " + challenge})
    ).status_code == 401
    assert (await finish(client, challenge, "777777")).status_code == 401
    session = (await finish(client, challenge)).raise_for_status().json()
    assert session["role"] == "admin"
    assert (
        await client.get(
            "catalog", headers={"Authorization": "Bearer " + session["token"]}
        )
    ).is_success
    assert (await finish(client, challenge)).status_code == 401


async def test_expired_replaced_exhausted_and_malformed(client, monkeypatch):
    enable(monkeypatch)
    first = (await start(client)).json()["challenge"]
    challenge = (await start(client)).json()["challenge"]
    assert (await finish(client, first)).status_code == 401
    for code in ("12345", "१२३४५६", "1234567", " 043182", 43182):
        assert (await finish(client, challenge, code)).status_code == 422
    for _ in range(5):
        assert (await finish(client, challenge, "000000")).status_code == 401
    assert (await finish(client, challenge)).status_code == 401


async def test_expiration_and_simultaneous_redemption(client, monkeypatch):
    enable(monkeypatch)
    monkeypatch.setattr(
        "services.api.app.api.now", lambda: now() - timedelta(minutes=6)
    )
    expired = (await start(client)).json()["challenge"]
    monkeypatch.setattr("services.api.app.api.now", now)
    assert (await finish(client, expired)).status_code == 401
    challenge = (await start(client)).json()["challenge"]
    results = await asyncio.gather(finish(client, challenge), finish(client, challenge))
    assert sorted(r.status_code for r in results) == [200, 401]


@pytest.mark.parametrize(
    "mode,code", [("production", CODE), ("development", ""), ("development", "12345x")]
)
async def test_mfa_fails_closed(client, monkeypatch, mode, code):
    enable(monkeypatch)
    challenge = (await start(client)).json()["challenge"]
    monkeypatch.setenv("MODE", mode)
    monkeypatch.setenv("MFA_DEMO_CODE", code)
    assert (await start(client)).status_code == 503
    assert (await finish(client, challenge)).status_code == 503


async def test_login_rate_limit_includes_otp(client, monkeypatch):
    enable(monkeypatch)
    challenge = (await start(client)).json()["challenge"]
    # The fixture signed in once, and the password step used a second slot.
    for _ in range(13):
        assert (await finish(client, "invalid")).status_code == 401
    assert (await finish(client, challenge)).status_code == 429
