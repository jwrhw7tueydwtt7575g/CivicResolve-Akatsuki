# Telegram chat and citizen alerts

The optional bot supports **private text chats**. It uses the existing CivicResolve intake, citizen confirmation, public tracking and case event history. Use only fictional demo data. Telegram receives what you type before CivicResolve can mask it. Never send passwords, identity documents or sensitive reports to the bot.

## Try it

Open [@civic_resolve_nanded_bot](https://t.me/civic_resolve_nanded_bot) and press Start. Choose one of the following modes.

- **Use your existing account.** Sign in as a citizen on the same CivicResolve deployment. Choose **Connect Telegram** in the desktop or browser sidebar, or in mobile preferences. Copy the complete `/link …` command and send it privately to the named bot within five minutes. Whoever uses this single-use code first can submit reports and receive eligible alerts on the account. Keep it private.
- **Try an isolated demo.** Send `/demo` in development mode. This creates a separate synthetic citizen with no sign-in credentials available to you. Disconnect before switching to a real linked demo account.

Send **Water supply problem in Nanded normal 2 people**. You can also type in Marathi or Hindi and answer the follow-up questions. Check the displayed draft. Use `/confirm` to submit or `/new` to start over. A successful submission returns a CR reference. Send `/status CR-…` with the complete reference to see public stages.

After pairing, the bot sends notices for eligible status changes, officer replies, escalations, estimates and deadline events. Notifications include the public case reference and omit private message text. Read the actual reply in CivicResolve. No historical alerts are replayed on first connection. Telegram notifications are real when the worker runs. Municipal dispatch and work orders remain simulated.

Use `/stop` or **Disconnect Telegram** to remove the binding and stop alerts. This does not erase the grievance, its audit history or messages already delivered to Telegram. A disconnected standalone demo account cannot be recovered through the bot. Signing out of CivicResolve alone does not revoke Telegram.

## Run locally

1. Configure the normal development stack with `make setup`. Create a bot in BotFather or use an authorized existing one. For a different bot set `TELEGRAM_USERNAME` in the root `.env` without the @ prefix.
2. Create `.cache/telegram.env` with file permissions 0600. Put a single line `TELEGRAM_BOT_TOKEN=<BotFather token>` there. The file is ignored by Git. Keep it out of the client environment, CI logs and screenshots. Revoke exposed credentials through BotFather, replace this file, then rerun the target.
3. Run `make telegram` instead of `make demo` to include the overlay, PostgreSQL migration and one long-polling replica. Run `npm run site` to serve the browser UI. Keep the machine online. The worker needs outbound HTTPS and cannot share the same token with another poller or an active webhook. It checks the bot username and registers the command menu on startup.
4. Inspect status with `docker compose -f compose.yaml -f compose.demo.yaml -f compose.telegram.yaml ps`. To stop delivery without touching case data, stop only the telegram service using the same Compose files. Keep only one active deployment per bot.

## Behavior and testing

The API stores a keyed digest of the pairing code and a separate keyed peer lookup. The chat address is encrypted with the existing vault key. The bot credential is loaded only into the poller. External language providers are disabled for the Telegram intake worker. Group messages are ignored. Chat replies are best effort. Acknowledged inbound updates are deduplicated with a durable cursor. Case alerts retry on the next scan after transient failure. A network timeout after a successful remote send can cause repeat delivery.

Run `uv run pytest -q tests/test_telegram.py` to exercise the real case logic using a simulated Telegram transport. For a device test, pair a fresh citizen, submit a public water report, send an officer reply from a second session and check that only an alert and the public reference arrive. Check that a restricted case generates no alert. Disconnect and repeat the officer reply. Verify the phone stays silent.

## Deadline notices

For an eligible linked reporter, the bot labels the four-hour warning, breach, 24-hour department escalation, 48-hour district escalation, 72-hour review requirement, revised estimate and completed administrative review. Notices carry the reference and a public status command. They omit the reason, private thread and photos. Protected cases are excluded. The bot cannot approve a delay or close a grievance.

Linked accounts can use `/points` to see their verified repair points by locality. Photo submission, supervision and recognition remain in the signed-in CivicResolve clients. Never send inspection evidence to Telegram.
