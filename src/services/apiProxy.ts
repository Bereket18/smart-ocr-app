import { getAppConfig } from "@/core/config/env";

import { getAuthToken } from "./firebase.service";

export type ProxyRoute = "/vision" | "/translate" | "/summarize";

/** Raised for local misconfiguration/auth problems, before any network call. */
export class ProxyRequestError extends Error {
  constructor(message: "PROXY_NOT_CONFIGURED" | "NOT_AUTHENTICATED") {
    super(message);
    this.name = "ProxyRequestError";
  }
}

export interface ProxyDeps {
  /** Overrides the configured base URL (tests). */
  baseUrl?: string | null;
  /** Overrides the Firebase ID token (tests). */
  token?: string | null;
  /** Overrides global fetch (tests). */
  fetchImpl?: typeof fetch;
}

/**
 * The only way the app reaches a billable provider. Sends the Firebase ID
 * token the Worker verifies; no provider key lives in the app bundle.
 */
export async function proxyPost(
  route: ProxyRoute,
  body: unknown,
  deps: ProxyDeps = {},
): Promise<Response> {
  const baseUrl = deps.baseUrl !== undefined ? deps.baseUrl : getAppConfig().apiBaseUrl;
  if (!baseUrl) throw new ProxyRequestError("PROXY_NOT_CONFIGURED");

  const token = deps.token !== undefined ? deps.token : await getAuthToken();
  if (!token) throw new ProxyRequestError("NOT_AUTHENTICATED");

  const doFetch = deps.fetchImpl ?? fetch;
  return doFetch(`${baseUrl}${route}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}
