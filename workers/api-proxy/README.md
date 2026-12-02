# Smart OCR API proxy (Cloudflare Worker)

Hides the billable keys (Vision / Groq / Translate), verifies the caller's Firebase
ID token, and enforces a per-user daily quota. The mobile app then needs only
`EXPO_PUBLIC_API_BASE_URL`.

## Routes

| Method | Path | Body | Proxies to |
|---|---|---|---|
| POST | `/vision` | Vision `images:annotate` JSON | Google Vision (with key) |
| POST | `/translate` | Google Translate v2 JSON | Google Translate (with key) |
| POST | `/summarize` | `{ "text": "..." }` | Groq chat completions (with key) |

All routes require `Authorization: Bearer <firebase-id-token>`.

## Setup

```bash
cd workers/api-proxy
npm install

# 1) Create the Worker project (first time only)
npx wrangler login
npx wrangler deploy --dry-run          # sanity check

# 2) Point PROJECT_ID at your dedicated Firebase project
#    edit wrangler.toml -> [vars] PROJECT_ID

# 3) Store secrets (never in wrangler.toml)
npx wrangler secret put VISION_KEY
npx wrangler secret put GROQ_KEY
npx wrangler secret put TRANSLATE_KEY

# 4) Optional but recommended: enable the quota KV namespace
npx wrangler kv namespace create RATE_LIMIT
#   copy the id into the [[kv_namespaces]] block, uncomment it

# 5) Deploy
npx wrangler deploy
```

Then set in the app `.env`:

```
EXPO_PUBLIC_API_BASE_URL=https://smart-ocr-api.<your-subdomain>.workers.dev
```

## Security notes

- Tokens are verified against Google's JWKS with issuer/audience = your project id.
- Requests are capped at ~6 MB to bound cost.
- If `RATE_LIMIT` is not bound, quota enforcement is skipped — bind it before launch.
- Keep `ALLOWED_ORIGIN` narrow in production (not `*`).
