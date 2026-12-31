"""Independent operator command. Never mount the signing key into API or worker."""

import argparse
import asyncio
import json
import os
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from sqlalchemy import select

from services.api.app.db import Audit, now, sessions
from services.api.app.ledger import canonical, verify


def signed(heads, key):
    data = dict(schema="civic-checkpoint-v1", at=now().isoformat(), heads=heads)
    return dict(data=data, signature=key.sign(canonical(data)).hex())


def authenticate(doc, public):
    public.verify(bytes.fromhex(doc["signature"]), canonical(doc["data"]))
    if doc["data"]["schema"] != "civic-checkpoint-v1":
        raise ValueError("Unknown checkpoint")
    return doc["data"]["heads"]


async def run(args):
    if args.command == "init":
        key = Ed25519PrivateKey.generate()
        with args.key.open("xb") as f:
            f.write(key.private_bytes_raw())
        with args.public.open("xb") as f:
            f.write(key.public_key().public_bytes_raw())
        return
    public = Ed25519PublicKey.from_public_bytes(args.public.read_bytes())
    trusted = None
    if args.file.exists():
        trusted = authenticate(json.loads(args.file.read_text()), public)
    elif args.command == "verify":
        raise FileNotFoundError(args.file)
    async with sessions() as db:
        rows = await db.scalars(select(Audit).order_by(Audit.trace, Audit.seq))
        heads = verify(rows, trusted, args.exact)
    if args.command == "sign":
        doc = signed(heads, Ed25519PrivateKey.from_private_bytes(args.key.read_bytes()))
        authenticate(doc, public)
        path = args.file.with_suffix(
            "." + doc["data"]["at"].replace(":", "-") + ".json"
        )
        with path.open("xb") as f:
            f.write(canonical(doc))
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(canonical(doc))
        tmp.replace(args.file)
    print(
        args.command, len(heads), "traces", sum(v[0] for v in heads.values()), "events"
    )


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["init", "sign", "verify"])
    parser.add_argument("--file", type=Path, default=Path("checkpoint.json"))
    parser.add_argument(
        "--key", type=Path, default=Path.home() / ".config/civicresolve/audit.key"
    )
    parser.add_argument("--public", type=Path, required=True)
    parser.add_argument(
        "--exact",
        action="store_true",
        help="Reject even valid additional events after the signed snapshot",
    )
    asyncio.run(run(parser.parse_args()))
