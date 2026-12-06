# Smart OCR API proxy (Cloudflare Worker)

Hides the billable keys (Vision / Groq / Translate), verifies the caller's Firebase
ID token, and enforces a per-user daily quota. The mobile app only needs
`EXPO_PUBLIC_API_BASE_URL`.

## Routes

| Method | Path | Body | Proxies to |
|---|---|---|---|
| POST | `/vision` | Vision `images:annotate` JSON | Google Vision (with key) |
| POST | `/translate` | Google Translate v2 JSON | Google Translate (with key) |
| POST | `/summarize` | `{ "text": "..." }` | Groq chat completions (with key) |

All routes require `Authorization: Bearer <firebase-id-token>`.

## Fails closed

The handler refuses to run in an unsafe configuration:

- Missing or `"*"` `ALLOWED_ORIGIN` → `500 misconfigured`.
- Missing `RATE_LIMIT` KV binding → `503 quota_unavailable` (never unmetered).
- Missing/invalid ID token → `401 unauthorized`.
- Body over the per-route cap (6 MB Vision, 256 KB Translate/summarize) → `413`.
- Non-JSON content type → `415`.

Per-user daily quota is counted in KV under `quota:{uid}:{YYYY-MM-DD}`.

## Setup

```bash
cd workers/api-proxy
npm install

# 1) Create the quota namespace and paste its id into wrangler.toml
npx wrangler kv namespace create RATE_LIMIT

# 2) Point PROJECT_ID and ALLOWED_ORIGIN at your dedicated Firebase project
#    and your app/web origin (never "*") in wrangler.toml [vars]

# 3) Store secrets (never in wrangler.toml)
npx wrangler secret put VISION_KEY
npx wrangler secret put GROQ_KEY
npx wrangler secret put TRANSLATE_KEY

# 4) Verify and deploy
npx wrangler deploy --dry-run
npx wrangler deploy
```

Then set in the app `.env`:

```
EXPO_PUBLIC_API_BASE_URL=https://smart-ocr-api.<your-subdomain>.workers.dev
```

## Tests

Handler tests run from the repo root (they are part of the app's Vitest run) or
standalone:

```bash
npm test            # from workers/api-proxy
npx vitest run workers/api-proxy   # from the repo root
```

They cover auth rejection, misconfiguration, quota, size caps, route allow-list,
and that no secret can leak into a response body.
