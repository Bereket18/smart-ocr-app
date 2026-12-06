import type { Deps, Env } from "./types";

const VISION_URL = "https://vision.googleapis.com/v1/images:annotate";
const TRANSLATE_URL = "https://translation.googleapis.com/language/translate/v2";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "llama-3.3-70b-versatile";

/** Per-route request-size caps. Images are large; text calls are not. */
const BODY_LIMITS: Record<string, number> = {
  "/vision": 6 * 1024 * 1024,
  "/translate": 256 * 1024,
  "/summarize": 256 * 1024,
};

type CorsHeaders = Record<string, string>;
type QuotaOutcome = "ok" | "user" | "global";

function cors(origin: string): CorsHeaders {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
}

function json(payload: unknown, status: number, headers: CorsHeaders): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...headers, "content-type": "application/json" },
  });
}

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

async function readBody(request: Request, limit: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;

  const text = await request.text();
  return text.length > limit ? null : text;
}

async function forward(
  deps: Deps,
  url: string,
  body: string,
  headers: CorsHeaders,
  extra: Record<string, string> = {},
): Promise<Response> {
  const upstream = await deps.fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...extra },
    body,
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...headers, "content-type": "application/json" },
  });
}

/** Builds the Groq payload from the client's `{ text }` body. */
function summarizeBody(body: string): string | { error: string } {
  let text = "";
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object" && "text" in parsed) {
      const candidate = (parsed as { text?: unknown }).text;
      if (typeof candidate === "string") text = candidate;
    }
  } catch {
    return { error: "invalid_json" };
  }

  if (!text.trim()) return { error: "text_required" };

  return JSON.stringify({
    model: GROQ_MODEL,
    max_tokens: 600,
    messages: [
      {
        role: "user",
        content:
          "You are a document assistant. Summarize the following scanned text in 5 to 10 " +
          `clear bullet points. Be concise. Start each point with •\n\n${text}`,
      },
    ],
  });
}

/**
 * Counts the request against the global day cap and the per-user cap.
 *
 * NOTE: KV is eventually consistent, so counters are approximate; the caps are
 * a cost backstop, not an exact meter. The global counter also blunts account
 * farming, which per-user quotas alone cannot stop.
 */
async function withinQuota(env: Env, uid: string, now: number): Promise<QuotaOutcome> {
  const store = env.RATE_LIMIT!;
  const day = new Date(now).toISOString().slice(0, 10);
  const userKey = `quota:${uid}:${day}`;
  const globalKey = `quota:*:${day}`;

  const perUserLimit = Number(env.DAILY_QUOTA ?? "200");
  // Defaults keep two KV writes per request under the free plan's 1,000
  // writes/day. Raise once the counter moves to Durable Objects or Workers Paid.
  const globalLimit = Number(env.GLOBAL_DAILY_QUOTA ?? "400");

  const [userRaw, globalRaw] = await Promise.all([
    store.get(userKey),
    store.get(globalKey),
  ]);
  const userCount = Number(userRaw ?? "0");
  const globalCount = Number(globalRaw ?? "0");

  if (globalCount >= globalLimit) return "global";
  if (userCount >= perUserLimit) return "user";

  await Promise.all([
    store.put(userKey, String(userCount + 1), { expirationTtl: 86_400 }),
    store.put(globalKey, String(globalCount + 1), { expirationTtl: 86_400 }),
  ]);
  return "ok";
}

/** Creates the Worker request handler with injectable token/fetch/clock deps. */
export function createHandler(deps: Deps) {
  return async function handle(request: Request, env: Env): Promise<Response> {
    // Fail closed: an open ("*") or missing origin is a deployment mistake.
    if (!env.PROJECT_ID || !env.ALLOWED_ORIGIN || env.ALLOWED_ORIGIN === "*") {
      return json({ error: "misconfigured" }, 500, {});
    }

    const headers = cors(env.ALLOWED_ORIGIN);

    // Emergency stop: disable the proxy without redeploying secrets.
    if (env.KILL_SWITCH === "true") {
      return json({ error: "service_disabled" }, 503, headers);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, headers);
    }

    const route = new URL(request.url).pathname.replace(/\/+$/, "");
    const bodyLimit = BODY_LIMITS[route];
    if (!bodyLimit) {
      return json({ error: "not_found" }, 404, headers);
    }

    // No quota store means no cost control: refuse instead of running unmetered.
    if (!env.RATE_LIMIT) {
      return json({ error: "quota_unavailable" }, 503, headers);
    }

    const token = bearerToken(request);
    const auth = token
      ? await deps.verifyToken(token, env)
      : ({ error: "invalid_token" } as const);
    if ("error" in auth) {
      return auth.error === "email_not_verified"
        ? json({ error: "email_not_verified" }, 403, headers)
        : json({ error: "unauthorized" }, 401, headers);
    }

    const quota = await withinQuota(env, auth.uid, deps.now ? deps.now() : Date.now());
    if (quota === "global") {
      return json({ error: "global_capacity_reached" }, 503, headers);
    }
    if (quota === "user") {
      return json({ error: "quota_exceeded" }, 429, headers);
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      return json({ error: "unsupported_media_type" }, 415, headers);
    }

    const body = await readBody(request, bodyLimit);
    if (body === null) {
      return json({ error: "payload_too_large" }, 413, headers);
    }

    try {
      if (route === "/vision") {
        return await forward(deps, `${VISION_URL}?key=${env.VISION_KEY}`, body, headers);
      }
      if (route === "/translate") {
        return await forward(deps, `${TRANSLATE_URL}?key=${env.TRANSLATE_KEY}`, body, headers);
      }

      const built = summarizeBody(body);
      if (typeof built !== "string") {
        return json(built, 400, headers);
      }
      return await forward(deps, GROQ_URL, built, headers, {
        authorization: `Bearer ${env.GROQ_KEY}`,
      });
    } catch {
      // Never echo upstream error detail: it can contain key fragments.
      return json({ error: "upstream_failed" }, 502, headers);
    }
  };
}
