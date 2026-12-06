# Smart OCR API proxy (Cloudflare Worker)

Hides the billable keys (Vision / Groq / Translate), verifies the caller's Firebase
ID token, and enforces per-user and global daily quotas. The mobile app only needs
`EXPO_PUBLIC_API_BASE_URL`.

## Routes

| Method | Path | Body | Proxies to |
|---|---|---|---|
| POST | `/vision` | Vision `images:annotate` JSON | Google Vision (with key) |
| POST | `/translate` | Google Translate v2 JSON | Google Translate (with key) |
| POST | `/summarize` | `{ "text": "..." }` | Groq chat completions (with key) |

All routes require `Authorization: Bearer <firebase-id-token>`.

## Token verification

`auth.ts` verifies every token against Google's rotating Firebase public keys
(unknown `kid` fails) and checks **`aud` = your project id**, `iss =
https://securetoken.google.com/<project id>`, and expiry, with the algorithm
pinned to `RS256` (so `alg: none` is rejected). A valid token minted for a
*different* Firebase project — for example the shared `netflix-replica-02`
project — is rejected because its `aud`/`iss` differ. Tests cover this by name.

## Fails closed

The handler refuses to run in an unsafe configuration:

- Missing or `"*"` `ALLOWED_ORIGIN`, or missing `PROJECT_ID` → `500 misconfigured`.
- `KILL_SWITCH = "true"` → `503 service_disabled` (stop the app without redeploying).
- Missing `RATE_LIMIT` KV binding → `503 quota_unavailable` (never unmetered).
- Missing/invalid ID token → `401 unauthorized`.
- `REQUIRE_VERIFIED_EMAIL = "true"` and unverified email → `403 email_not_verified`.
- Per-user cap reached → `429 quota_exceeded`; global cap reached → `503 global_capacity_reached`.
- Body over the per-route cap (6 MB Vision, 256 KB Translate/summarize) → `413`.
- Non-JSON content type → `415`.

Anti-abuse notes: per-user quotas alone do not stop account farming (anyone can
register unlimited emails), which is why there is also a global daily cap. IP
allow-listing is impractical from a Worker; rely on quotas plus Google budget
alerts. `REQUIRE_VERIFIED_EMAIL` is wired but defaults to `false` — turn it on
only after the app sends Firebase email-verification links, or every new account
will be locked out.

## KV limits and alternatives

Workers KV (free) allows **1,000 writes/day** ([docs](https://developers.cloudflare.com/kv/platform/limits/));
Paid includes 1M writes/month. This handler performs **two writes per allowed
request** (per-user counter + global counter), so the free plan tops out at
roughly **500 requests/day across all users** — fine for a demo, not for launch.
Two further caveats: a single KV key accepts only ~1 write/second (the global
counter is a hot key), and KV is eventually consistent, so counters are
approximate.

The default `GLOBAL_DAILY_QUOTA = "400"` keeps the design inside the free tier.
For real traffic, choose one:

1. **Workers Paid ($5/mo)** — KV writes become 1M/month; keep this code as-is.
2. **SQLite-backed Durable Object counter** — strongly consistent and strictly
   ordered; the free plan allows 100,000 rows written/day. This is the right fix
   for a strict global cap and removes the hot-key problem.
3. The **Rate Limiting binding** (`[[ratelimits]]`, approximate, per-location,
   10s/60s windows) complements the above for burst control; it cannot express a
   daily cap on its own.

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

```bash
npm test            # from workers/api-proxy
npx vitest run workers/api-proxy   # from the repo root
```

`handler.test.ts` covers request handling (auth, quotas, caps, size, routes, no
secret leakage). `auth.test.ts` covers real JWT verification: wrong `aud`
(other Firebase project), wrong `iss`, expired, unknown `kid`, `alg: none`,
tampered signature, missing subject, and the verified-email requirement.
