"""Create a local .env. Only local service secrets are generated; optional
external provider keys (Sarvam, CommandCode, Langfuse cloud, OCR.space) stay
blank until a real credential is pasted in, because the app treats a non-empty
value as "provider configured"."""

import secrets
import sys
from pathlib import Path

REQUIRED = frozenset(
    {
        "DEMO_PASSWORD",
        "POSTGRES_PASSWORD",
        "JWT_KEY",
        "VAULT_KEY",
        "GRAFANA_PASSWORD",
        "LANGFUSE_DB_PASSWORD",
        "LANGFUSE_NEXTAUTH_SECRET",
        "LANGFUSE_SALT",
        "LANGFUSE_ADMIN_PASSWORD",
    }
)


def main(path=".env", example=".env.example"):
    file = Path(path)
    if file.exists():
        return
    with open(file, "x") as out:
        file.chmod(0o600)
        for line in Path(example).read_text().splitlines():
            key = line.split("=", 1)[0]
            value = (
                secrets.token_urlsafe(32)
                if line.endswith("=") and key in REQUIRED
                else ""
            )
            print(line + value, file=out)


if __name__ == "__main__":
    main(*sys.argv[1:])
