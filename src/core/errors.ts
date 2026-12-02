/**
 * Typed application errors + a small Result type.
 * Core layer: no React / Firebase / Expo imports.
 */

export type ErrorCode =
  | "CONFIG_MISSING"
  | "NOT_AUTHENTICATED"
  | "NETWORK"
  | "API_ERROR"
  | "VALIDATION"
  | "STORAGE"
  | "PROCESSOR_FAILED"
  | "UNKNOWN";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
    // Restore prototype chain (needed when targeting ES5 output).
    Object.setPrototypeOf(this, AppError.prototype);
  }

  /** Normalise anything thrown into an AppError. */
  static from(error: unknown, fallback: ErrorCode = "UNKNOWN"): AppError {
    if (error instanceof AppError) return error;
    if (error instanceof Error) return new AppError(fallback, error.message, error);
    return new AppError(fallback, "An unknown error occurred", error);
  }
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err(error: AppError): Result<never> {
  return { ok: false, error };
}
