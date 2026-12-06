export interface Env {
  PROJECT_ID: string;
  ALLOWED_ORIGIN: string;
  VISION_KEY: string;
  GROQ_KEY: string;
  TRANSLATE_KEY: string;
  DAILY_QUOTA?: string;
  RATE_LIMIT?: KVNamespace;
}

export interface Deps {
  /** Resolves a Firebase ID token to a uid, or null when invalid/expired. */
  verifyToken(token: string, env: Env): Promise<string | null>;
  /** Injected so tests can avoid real network calls. */
  fetch: typeof fetch;
  /** Injected clock for deterministic quota-day tests. */
  now?: () => number;
}
