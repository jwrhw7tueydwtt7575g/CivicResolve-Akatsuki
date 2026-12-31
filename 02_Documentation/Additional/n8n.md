# Local n8n alert workflow

[Open the dashboard](http://127.0.0.1:5678/home/workflows) and select **CivicResolve · Alert fallback**. Docker keeps workflows in the n8ndata volume.

## Setup and maintenance

1. Start the usual CivicResolve stack with PostgreSQL, Redis and the worker. For a new n8n installation, run `docker compose --profile n8n up -d --no-deps notification-bridge n8n`, create the owner account in the dashboard and generate a local API key.
2. Keep `N8N_API_KEY` in the ignored local `.env`. The setup script uses it only on loopback. The optional `N8N_LICENSE_ACTIVATION_KEY` is separate and the script never submits it. Use the n8n license panel for activation.
3. Set `NOTIFY_WEBHOOK_URL=http://n8n:5678/webhook/civic-notify`. Use the same `NOTIFY_WEBHOOK_SECRET` for the worker and bridge. Existing installations without a dedicated secret use the app signing key. Set the SMTP provider fields and a fallback address in `ALERT_FALLBACK_EMAIL` or `SMTP_USER`. Recreate affected containers when changing runtime settings.
4. Run `make n8n` to start the local workflow services, publish the version in `infra/civic-notify.json` and run signed and unsigned checks. The checks send no mail. Keep changes to the managed workflow in that JSON file. Running setup again reconciles the same workflow and prints its link.

## Delivery behavior

When SMS fails, the worker posts a masked, signed alert to n8n. The internal bridge checks the signature, role, text, current privacy policy and active outbox claim. A verified citizen address requires email opt-in. Otherwise the bridge uses the configured fallback address. It never takes an email address from a webhook.

The workflow returns success only after SMTP accepts the message. Direct SMTP handles webhook failures. Both paths use the same Redis key to prevent concurrent sends. Both depend on the configured mail provider, so a provider outage can affect both paths. Check the notification delivery records for the outcome. The workflow disables execution payload storage. The separate department dispatch route and the judging monitor are outside this workflow.
