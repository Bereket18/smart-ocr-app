/**
 * Production-safe logger. Suppresses debug/info in production and redacts
 * credential-looking keys before printing. Never logs raw API keys or tokens.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const MIN_LEVEL: LogLevel = IS_PRODUCTION ? "warn" : "debug";

const REDACTED = "[redacted]";
const SENSITIVE_KEYS = [
  "key",
  "apikey",
  "api_key",
  "token",
  "authorization",
  "password",
  "secret",
];

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;

  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEYS.includes(key.toLowerCase())
      ? REDACTED
      : redact(entry, depth + 1);
  }
  return output;
}

export interface Logger {
  debug(message: string, meta?: unknown): void;
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
  child(scope: string): Logger;
}

export function createLogger(scope: string): Logger {
  function emit(level: LogLevel, message: string, meta?: unknown): void {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[MIN_LEVEL]) return;

    const prefix = `[${level.toUpperCase()}][${scope}] ${message}`;
    const payload = meta === undefined ? undefined : redact(meta);

    if (level === "error") {
      console.error(prefix, payload);
    } else if (level === "warn") {
      console.warn(prefix, payload);
    } else {
      // debug + info go to log so they are easy to filter.
      console.log(prefix, payload);
    }
  }

  return {
    debug: (message, meta) => emit("debug", message, meta),
    info: (message, meta) => emit("info", message, meta),
    warn: (message, meta) => emit("warn", message, meta),
    error: (message, meta) => emit("error", message, meta),
    child: (nested) => createLogger(`${scope}:${nested}`),
  };
}

/** Shared root logger. Feature code may derive scoped loggers via `child`. */
export const logger = createLogger("app");
