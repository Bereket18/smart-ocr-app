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

async function withinQuota(env: Env, uid: string, now: number): Promise<boolean> {
  // The KV namespace is required; the handler rejects requests without it, so
  // this never runs as an unbounded (unmetered) path.
  const store = env.RATE_LIMIT!;
  const limit = Number(env.DAILY_QUOTA ?? "200");
  const day = new Date(now).toISOString().slice(0, 10);
  const key = `quota:${uid}:${day}`;

  const current = Number((await store.get(key)) ?? "0");
  if (current >= limit) return false;

  await store.put(key, String(current + 1), { expirationTtl: 86_400 });
  return true;
}

/** Creates the Worker request handler with injectable token/fetch/clock deps. */
export function createHandler(deps: Deps) {
  return async function handle(request: Request, env: Env): Promise<Response> {
    // Fail closed: an open ("*") or missing origin is a deployment mistake.
    if (!env.PROJECT_ID || !env.ALLOWED_ORIGIN || env.ALLOWED_ORIGIN === "*") {
      return json({ error: "misconfigured" }, 500, {});
    }

    const headers = cors(env.ALLOWED_ORIGIN);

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
    const uid = token ? await deps.verifyToken(token, env) : null;
    if (!uid) {
      return json({ error: "unauthorized" }, 401, headers);
    }

    if (!(await withinQuota(env, uid, deps.now ? deps.now() : Date.now()))) {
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
