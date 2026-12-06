/**
 * Smart OCR API proxy (Cloudflare Worker) entrypoint.
 *
 * Billable keys (Vision / Groq / Translate) live only as Worker secrets. Every
 * request must carry a Firebase ID token that verifies against Google's JWKS,
 * and each uid is limited to DAILY_QUOTA calls per day through the required
 * RATE_LIMIT KV namespace. See README.md and handler.ts.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";

import { createHandler } from "./handler";
import type { Env } from "./types";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

async function verifyToken(token: string, env: Env): Promise<string | null> {
  if (!env.PROJECT_ID) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${env.PROJECT_ID}`,
      audience: env.PROJECT_ID,
    });
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

const handle = createHandler({ verifyToken, fetch });

export default { fetch: handle };
