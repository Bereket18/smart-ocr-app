import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

import type { Env, VerifyResult } from "./types";

const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

/**
 * Builds the token verifier around a JWKS resolver. Exported so tests can pass
 * a local key set and mint tokens without touching Google's endpoints.
 *
 * Checks: RS256 signature against rotating public keys (unknown `kid` fails),
 * `aud` = project id, `iss` = securetoken.google.com/<project id>, and expiry.
 * `alg: none` is rejected by pinning the algorithm allow-list.
 */
export function createVerifyToken(jwks: JWTVerifyGetKey) {
  return async function verifyToken(
    token: string,
    env: Env,
  ): Promise<VerifyResult> {
    if (!env.PROJECT_ID) return { error: "invalid_token" };

    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: `https://securetoken.google.com/${env.PROJECT_ID}`,
        audience: env.PROJECT_ID,
        algorithms: ["RS256"],
      });

      if (typeof payload.sub !== "string" || payload.sub.length === 0) {
        return { error: "invalid_token" };
      }
      if (
        env.REQUIRE_VERIFIED_EMAIL === "true" &&
        payload.email_verified !== true
      ) {
        return { error: "email_not_verified" };
      }

      return { uid: payload.sub };
    } catch {
      return { error: "invalid_token" };
    }
  };
}

/** Production verifier: Google's rotating Firebase public keys. */
export const verifyToken = createVerifyToken(
  createRemoteJWKSet(new URL(FIREBASE_JWKS_URL)),
);
