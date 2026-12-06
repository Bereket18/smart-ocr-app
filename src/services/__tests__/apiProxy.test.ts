import { describe, expect, it, vi } from "vitest";

import { ProxyRequestError, proxyPost } from "../apiProxy";

// firebase.service initialises the Firebase app on import; tests inject deps,
// so stub it to keep the module graph free of a live SDK. (vi.mock is hoisted.)
vi.mock("../firebase.service", () => ({
  getAuthToken: vi.fn(async () => "id-token"),
}));

function okResponse(): Response {
  return new Response("{}", { status: 200 });
}

describe("proxyPost", () => {
  it("POSTs to the proxy route with a bearer token and JSON body", async () => {
    const fetchImpl = vi.fn(async () => okResponse());

    await proxyPost(
      "/summarize",
      { text: "hello" },
      { baseUrl: "https://proxy.example", token: "id-token", fetchImpl },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://proxy.example/summarize");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ text: "hello" }));
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer id-token");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("fails before any network call when the proxy is not configured", async () => {
    const fetchImpl = vi.fn(async () => okResponse());

    await expect(
      proxyPost("/vision", {}, { baseUrl: null, token: "t", fetchImpl }),
    ).rejects.toBeInstanceOf(ProxyRequestError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails before any network call without an auth token", async () => {
    const fetchImpl = vi.fn(async () => okResponse());

    await expect(
      proxyPost("/vision", {}, { baseUrl: "https://proxy.example", token: null, fetchImpl }),
    ).rejects.toMatchObject({ message: "NOT_AUTHENTICATED" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns the raw response so callers can read non-2xx statuses", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 429 }));

    const response = await proxyPost(
      "/vision",
      {},
      { baseUrl: "https://proxy.example", token: "t", fetchImpl },
    );

    expect(response.status).toBe(429);
  });
});
