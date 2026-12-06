/**
 * Smart OCR API proxy (Cloudflare Worker) entrypoint.
 *
 * Billable keys (Vision / Groq / Translate) live only as Worker secrets. Every
 * request must carry a Firebase ID token verified in `auth.ts`, and is limited
 * by a per-user and a global daily quota in the required RATE_LIMIT KV
 * namespace. See README.md.
 */
import { verifyToken } from "./auth";
import { createHandler } from "./handler";

const handle = createHandler({ verifyToken, fetch });

export default { fetch: handle };
