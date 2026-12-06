export interface Env {
  PROJECT_ID: string;
  ALLOWED_ORIGIN: string;
  VISION_KEY: string;
  GROQ_KEY: string;
  TRANSLATE_KEY: string;
  /** Per-user daily request cap. */
  DAILY_QUOTA?: string;
  /** Cap across all users, to blunt account farming. */
  GLOBAL_DAILY_QUOTA?: string;
  /** "true" rejects tokens whose email is not verified. */
  REQUIRE_VERIFIED_EMAIL?: string;
  /** "true" disables the proxy entirely (emergency stop). */
  KILL_SWITCH?: string;
  RATE_LIMIT?: KVNamespace;
}

export type VerifyResult =
  | { uid: string }
  | { error: "invalid_token" | "email_not_verified" };

export interface Deps {
  /** Verifies a Firebase ID token (signature + aud + iss + expiry). */
  verifyToken(token: string, env: Env): Promise<VerifyResult>;
  /** Injected so tests can avoid real network calls. */
  fetch: typeof fetch;
  /** Injected clock for deterministic quota-day tests. */
  now?: () => number;
}
