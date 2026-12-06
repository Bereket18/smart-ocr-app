import { describe, expect, it, vi } from "vitest";

import { createHandler } from "../handler";
import type { Deps, Env } from "../types";

const NOW = Date.parse("2026-12-06T12:00:00Z");

interface FakeKv {
  map: Map<string, string>;
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: unknown): Promise<void>;
}

function fakeKv(seed: Record<string, string> = {}): FakeKv {
  const map = new Map(Object.entries(seed));
  return {
    map,
    async get(key) {
      return map.get(key) ?? null;
    },
    async put(key, value) {
      map.set(key, value);
    },
  };
}

function env(overrides: Partial<Env> = {}): Env {
  return {
    PROJECT_ID: "proj-1",
    ALLOWED_ORIGIN: "https://app.example",
    VISION_KEY: "vision-secret",
    GROQ_KEY: "groq-secret",
    TRANSLATE_KEY: "translate-secret",
    DAILY_QUOTA: "3",
    RATE_LIMIT: fakeKv() as unknown as KVNamespace,
    ...overrides,
  };
}

function deps(overrides: Partial<Deps> = {}): Deps {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
  return {
    verifyToken: async (token) =>
      token === "good" ? { uid: "uid-1" } : { error: "invalid_token" },
    fetch: fetchMock as unknown as typeof fetch,
    now: () => NOW,
    ...overrides,
  };
}

function post(
  path: string,
  body: unknown = {},
  options: { token?: string | null; contentType?: string; rawBody?: string } = {},
): Request {
  const token = options.token === undefined ? "good" : options.token;
  const headers: Record<string, string> = {
    "content-type": options.contentType ?? "application/json",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return new Request(`https://proxy.example${path}`, {
    method: "POST",
    headers,
    body: options.rawBody ?? JSON.stringify(body),
  });
}

describe("api proxy handler: rejections", () => {
  it("answers CORS preflight with the configured origin", async () => {
    const handler = createHandler(deps());
    const response = await handler(
      new Request("https://proxy.example/vision", { method: "OPTIONS" }),
      env(),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example");
  });

  it("rejects non-POST methods", async () => {
    const handler = createHandler(deps());
    const response = await handler(new Request("https://proxy.example/vision"), env());
    expect(response.status).toBe(405);
  });

  it("rejects unknown routes", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/vision/extra", {}), env());
    expect(response.status).toBe(404);
  });

  it("rejects a missing token without calling the verifier", async () => {
    const verifyToken = vi.fn(async () => "uid-1");
    const handler = createHandler(deps({ verifyToken }));

    const response = await handler(post("/vision", {}, { token: null }), env());

    expect(response.status).toBe(401);
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it("rejects an invalid or expired token", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/vision", {}, { token: "stale" }), env());
    expect(response.status).toBe(401);
  });

  it("fails closed when the quota namespace is missing", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/translate", {}), env({ RATE_LIMIT: undefined }));
    expect(response.status).toBe(503);
  });

  it("fails closed on an open or missing origin", async () => {
    const handler = createHandler(deps());
    expect((await handler(post("/vision", {}), env({ ALLOWED_ORIGIN: "*" }))).status).toBe(500);
    expect((await handler(post("/vision", {}), env({ ALLOWED_ORIGIN: "" }))).status).toBe(500);
    expect((await handler(post("/vision", {}), env({ PROJECT_ID: "" }))).status).toBe(500);
  });

  it("enforces the per-user daily quota", async () => {
    const kv = fakeKv({ "quota:uid-1:2026-12-06": "3" });
    const handler = createHandler(deps());

    const response = await handler(
      post("/vision", {}),
      env({ RATE_LIMIT: kv as unknown as KVNamespace, DAILY_QUOTA: "3" }),
    );

    expect(response.status).toBe(429);
  });

  it("increments the per-user and global counters for allowed calls", async () => {
    const kv = fakeKv();
    const handler = createHandler(deps());

    const response = await handler(
      post("/vision", {}),
      env({ RATE_LIMIT: kv as unknown as KVNamespace }),
    );

    expect(response.status).toBe(200);
    expect(kv.map.get("quota:uid-1:2026-12-06")).toBe("1");
    expect(kv.map.get("quota:*:2026-12-06")).toBe("1");
  });

  it("enforces the global daily cap across accounts", async () => {
    const kv = fakeKv({ "quota:*:2026-12-06": "900" });
    const handler = createHandler(deps());

    const response = await handler(
      post("/vision", {}),
      env({ RATE_LIMIT: kv as unknown as KVNamespace, GLOBAL_DAILY_QUOTA: "900" }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "global_capacity_reached" });
  });

  it("honours the kill switch", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/vision", {}), env({ KILL_SWITCH: "true" }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "service_disabled" });
  });

  it("returns 403 for an unverified email when required", async () => {
    const handler = createHandler(
      deps({ verifyToken: async () => ({ error: "email_not_verified" }) }),
    );

    const response = await handler(post("/vision", {}), env({ REQUIRE_VERIFIED_EMAIL: "true" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "email_not_verified" });
  });

  it("rejects oversized bodies per route", async () => {
    const handler = createHandler(deps());
    const big = `{"q":"${"x".repeat(300_000)}"}`;

    const response = await handler(post("/translate", {}, { rawBody: big }), env());
    expect(response.status).toBe(413);
  });

  it("rejects non-JSON content types", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/vision", {}, { contentType: "text/plain" }), env());
    expect(response.status).toBe(415);
  });

  it("never returns key material in a rejection body", async () => {
    const handler = createHandler(deps());
    const response = await handler(post("/vision", {}, { token: "stale" }), env());
    const text = await response.text();

    expect(text).not.toContain("vision-secret");
    expect(text).not.toContain("groq-secret");
  });
});

describe("api proxy handler: forwarding", () => {
  it("forwards Vision JSON with the secret key appended", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ responses: [] }), { status: 200 }),
    );
    const handler = createHandler(deps({ fetch: fetchMock as unknown as typeof fetch }));
    const body = { requests: [{ features: [{ type: "DOCUMENT_TEXT_DETECTION" }] }] };

    const response = await handler(post("/vision", body), env());

    expect(response.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://vision.googleapis.com/v1/images:annotate?key=vision-secret");
    expect(init.body).toBe(JSON.stringify(body));
  });

  it("forwards Translate JSON with the secret key appended", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const handler = createHandler(deps({ fetch: fetchMock as unknown as typeof fetch }));

    await handler(post("/translate", { q: "hi", target: "fr", format: "text" }), env());

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://translation.googleapis.com/language/translate/v2?key=translate-secret",
    );
  });

  it("builds the Groq payload and sends its key as a bearer header", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const handler = createHandler(deps({ fetch: fetchMock as unknown as typeof fetch }));

    await handler(post("/summarize", { text: "some document" }), env());

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer groq-secret");
    expect(String(init.body)).toContain("some document");
    expect(String(init.body)).toContain("llama-3.3-70b-versatile");
  });

  it("returns 400 for an empty summarize request and never calls upstream", async () => {
    const fetchMock = vi.fn();
    const handler = createHandler(deps({ fetch: fetchMock as unknown as typeof fetch }));

    const response = await handler(post("/summarize", { text: "   " }), env());

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps upstream failures to a detail-free 502", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("connect ECONNREFUSED /key=vision-secret");
    });
    const handler = createHandler(deps({ fetch: fetchMock as unknown as typeof fetch }));

    const response = await handler(post("/vision", {}), env());
    const text = await response.text();

    expect(response.status).toBe(502);
    expect(text).not.toContain("vision-secret");
  });
});
