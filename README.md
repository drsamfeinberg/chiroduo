# ChiroDuo Dialpad Webhook Relay

Lightweight relay that accepts Dialpad HS256-signed JWT webhooks and forwards the decoded JSON event to a Grok Bot routine webhook.

## Routes

- `POST /webhook/dialpad` — verify the Dialpad JWT and forward the payload
- `GET /health` — service health and whether runtime secrets are configured
- `GET /` — status page with no event history

## Runtime secrets

- `DIALPAD_WEBHOOK_SECRET` — shared secret Dialpad uses to sign webhook JWTs
- `GROK_WEBHOOK_BEARER_TOKEN` — Bearer token for the Grok Bot routine webhook
- `GROK_WEBHOOK_URL` — optional override for the upstream webhook URL

The relay never logs request bodies, phone numbers, names, or message text.

Runtime secrets are read from the published app environment on each request.
A new deployment reloads the latest App Secret values.

## Local development

```bash
npm install
npm test
npm run build
npm start
```

## Tests

```bash
npm test
```
