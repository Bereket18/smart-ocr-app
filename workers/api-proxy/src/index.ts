/**
 * Smart OCR API proxy (Cloudflare Worker).
 *
 * Why: billable keys (Vision / Groq / Translate) must never ship in the app.
 * The client sends its Firebase ID token; this Worker verifies it, enforces a
 * daily per-user quota, then proxies to the provider with the secret key.
 *
 * Deploy: see README.md. Set secrets with `wrangler secret put NAME`.
 */

import { createRemoteJWKSet, jwtVerify } from "jose";

export interface Env {
  PROJECT_ID: string;
  ALLOWED_ORIGIN: string;
  VISION_KEY: string;
  GROQ_KEY: string;
  TRANSLATE_KEY: string;
  DAILY_QUOTA?: string;
  RATE_LIMIT?: KVNamespace;
}

type CorsHeaders = Record<string, string>;

const VISION_URL = "https://vision.googleapis.com/v1/images:annotate";
const TRANSLATE_URL = "https://translation.googleapis.com/language/translate/v2";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const MAX_BODY_BYTES = 6 * 1024 * 1024; // ~6 MB (base64 image)
const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

function cors(origin: string): CorsHeaders {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function json(payload: unknown, status: number, headers: CorsHeaders): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...headers, "content-type": "application/json" },
  });
}

async function getUid(request: Request, env: Env): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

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

async function withinQuota(env: Env, uid: string): Promise<boolean> {
  if (!env.RATE_LIMIT) return true; // KV not configured yet — no quota enforcement.

  const limit = Number(env.DAILY_QUOTA ?? "200");
  const day = new Date().toISOString().slice(0, 10);
  const key = `quota:${uid}:${day}`;

  const current = Number((await env.RATE_LIMIT.get(key)) ?? "0");
  if (current >= limit) return false;

  await env.RATE_LIMIT.put(key, String(current + 1), { expirationTtl: 86_400 });
  return true;
}

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return null;

  const text = await request.text();
  return text.length > MAX_BODY_BYTES ? null : text;
}

async function forward(url: string, body: string, headers: CorsHeaders): Promise<Response> {
  const upstream = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...headers, "content-type": "application/json" },
  });
}

function summarize(url: string, body: string, env: Env, headers: CorsHeaders): Promise<Response> {
  let text = "";
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object" && "text" in parsed) {
      const candidate = (parsed as { text?: unknown }).text;
      if (typeof candidate === "string") text = candidate;
    }
  } catch {
    return Promise.resolve(json({ error: "invalid_json" }, 400, headers));
  }

  if (!text.trim()) {
    return Promise.resolve(json({ error: "text_required" }, 400, headers));
  }

  const payload = JSON.stringify({
    model: "llama-3.3-70b-versatile",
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

  return forward(url, payload, headers);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = cors(env.ALLOWED_ORIGIN || "*");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, headers);
    }

    const route = new URL(request.url).pathname.replace(/\/+$/, "");
    if (!["/vision", "/translate", "/summarize"].includes(route)) {
      return json({ error: "not_found" }, 404, headers);
    }

    const uid = await getUid(request, env);
    if (!uid) return json({ error: "unauthorized" }, 401, headers);

    if (!(await withinQuota(env, uid))) {
      return json({ error: "quota_exceeded" }, 429, headers);
    }

    const body = await readBody(request);
    if (body === null) return json({ error: "payload_too_large" }, 413, headers);

    try {
      if (route === "/vision") {
        return await forward(`${VISION_URL}?key=${env.VISION_KEY}`, body, headers);
      }
      if (route === "/translate") {
        return await forward(`${TRANSLATE_URL}?key=${env.TRANSLATE_KEY}`, body, headers);
      }
      return await summarize(GROQ_URL, body, env, headers);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "unknown";
      return json({ error: "upstream_failed", detail }, 502, headers);
    }
  },
};
