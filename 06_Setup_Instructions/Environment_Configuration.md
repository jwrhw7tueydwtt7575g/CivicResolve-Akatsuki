# Environment configuration

Settings live in `01_Source_Code/Backend/.env`. `make setup` creates it from `.env.example` and generates the local secrets. Leave optional provider keys blank to keep that provider off. Never commit or submit `.env`.

```dotenv
MODE=development
# Optional simulated staff verification. Requires development mode and six ASCII digits.
MFA_ENABLED=0
MFA_DEMO_CODE=
DEMO_PASSWORD=
POSTGRES_PASSWORD=
JWT_KEY=
VAULT_KEY=
DATABASE_URL=sqlite+aiosqlite:///civic.db
REDIS_URL=redis://localhost:6379/0
GRAFANA_PASSWORD=
LANGFUSE_DB_PASSWORD=
LANGFUSE_NEXTAUTH_SECRET=
LANGFUSE_SALT=
LANGFUSE_ADMIN_PASSWORD=
# When tracing to a different project, keep the local nanded-demo setup keys separate.
# LANGFUSE_INIT_PROJECT_PUBLIC_KEY=
# LANGFUSE_INIT_PROJECT_SECRET_KEY=
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
LANGFUSE_PUBLIC_DEMO=1
LANGFUSE_HOST=
LANGFUSE_ADMIN_EMAIL=admin@example.invalid
LANGFUSE_PROJECT_ID=
LANGFUSE_PUBLIC_BASE_URL=
# Local n8n administration only. Keep these separate from webhook signing.
N8N_API_KEY=
N8N_LICENSE_ACTIVATION_KEY=
N8N_HOST=localhost
N8N_PROTOCOL=http
N8N_WEBHOOK_URL=http://localhost:5678
N8N_BASIC_AUTH_USER=admin
N8N_BASIC_AUTH_PASSWORD=
N8N_ENCRYPTION_KEY=
SARVAM_API_KEY=
OCR_SPACE_KEY=
VOICE_PROVIDER=auto
CMD_API_KEY=
ORCH_LLM_URL=https://api.commandcode.ai/provider/v1/chat/completions
ORCH_LLM_MODEL=deepseek/deepseek-v4-flash
CHAT_LLM_PHRASING=auto
# Optional local Qwen2.5 Instruct directory. Empty uses the urgency rules.
URGENCY_MODEL_PATH=
VISION_PROVIDER=off
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_SECONDS=20
# Maximum number of Gemini image attempts across this database, including failures.
GEMINI_PHOTO_LIMIT=2
NEWS_FEED_ENABLED=0
NEWS_ALLOWLIST_DOMAINS=

# Optional public HTTPS XYZ imagery. Leave empty to avoid tile requests.
MAP_TILE_URL=
MAP_TILE_ATTRIBUTION=
MAP_TILE_MAX_ZOOM=18
COMPLETION_MAX_DISTANCE_M=250
# Expo builds use EXPO_PUBLIC_MAP_TILE_URL, EXPO_PUBLIC_MAP_TILE_ATTRIBUTION,
# EXPO_PUBLIC_MAP_TILE_MAX_ZOOM. Never embed private credentials.
# Optional signed webhook for department dispatch (n8n / Zapier / mock endpoint).
# Empty disables outbound calls. WEBHOOK_SECRET defaults to JWT_KEY when unset.
DEPT_WEBHOOK_URL=
WEBHOOK_SECRET=
# Optional signed webhook for masked thread notifications (n8n/Zapier/email/SMS gateway).
# No citizen message text or contact details are included.
NOTIFY_WEBHOOK_URL=
NOTIFY_WEBHOOK_SECRET=
# Operational case alerts. Use E.164 destinations only in local .env.
# Twilio first, then signed n8n, then email (defaults to SMTP_USER).
SMS_ALERTS_ENABLED=0
CITIZEN_ALERT_PHONE=
OFFICER_ALERT_PHONE=
ALERT_FALLBACK_EMAIL=
# Trusted tracking origin for email links and inline QR codes.
VITE_PUBLIC_SITE_URL=http://127.0.0.1:4173
# Direct providers. Ordinary opt-in notifications prefer configured n8n.
SMTP_HOST=
SMTP_PORT=587
SMTP_TLS=1
SMTP_SSL=0
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM=
# Optional JSON coordinate map for duplicate proximity:
# ZONE_COORDS_JSON={"Central":[19.1383,77.3210],"North":[19.1483,77.3210]}
# ZONE_PROXIMITY_KM=15

# Isolated synthetic HackFusion lab only. The launcher enables this for its own process.
POLICY_LAB=0
POLICY_ROOT=HackFusion_Policy_Updates

# Local-only photo screening. Flag for human review by default.
AI_IMAGE_BLOCK=0
AI_IMAGE_MODEL_PATH=

```
