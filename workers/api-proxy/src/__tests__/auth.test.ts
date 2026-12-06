import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type JWK,
  type KeyLike,
} from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { createVerifyToken } from "../auth";
import type { Env } from "../types";

const NOW = Math.floor(Date.parse("2026-12-06T12:00:00Z") / 1000);
const PROJECT_ID = "proj-1";
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;

let verify: ReturnType<typeof createVerifyToken>;
let privateKey: KeyLike;
let otherPrivateKey: KeyLike;

function env(overrides: Partial<Env> = {}): Env {
  return {
    PROJECT_ID,
    ALLOWED_ORIGIN: "https://app.example",
    VISION_KEY: "v",
    GROQ_KEY: "g",
    TRANSLATE_KEY: "t",
    ...overrides,
  };
}

interface MintOptions {
  key?: KeyLike;
  kid?: string;
  aud?: string;
  iss?: string;
  sub?: string | null;
  exp?: number;
  emailVerified?: boolean;
}

async function mint(options: MintOptions = {}): Promise<string> {
  const jwt = new SignJWT({ email_verified: options.emailVerified ?? true })
    .setProtectedHeader({ alg: "RS256", kid: options.kid ?? "kid-1" })
    .setIssuedAt(NOW - 10)
    .setIssuer(options.iss ?? ISSUER)
    .setAudience(options.aud ?? PROJECT_ID)
    .setExpirationTime(options.exp ?? NOW + 3600);

  if (options.sub !== null) jwt.setSubject(options.sub ?? "uid-1");

  return jwt.sign(options.key ?? privateKey);
}

/** An unsigned `alg: none` token, as an attacker would craft. */
function algNoneToken(): string {
  const enc = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = enc({ alg: "none", typ: "JWT" });
  const payload = enc({
    sub: "uid-1",
    aud: PROJECT_ID,
    iss: ISSUER,
    exp: NOW + 3600,
  });
  return `${header}.${payload}.`;
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  otherPrivateKey = (await generateKeyPair("RS256")).privateKey;

  const jwk = (await exportJWK(pair.publicKey)) as JWK;
  jwk.kid = "kid-1";
  jwk.alg = "RS256";
  jwk.use = "sig";

  verify = createVerifyToken(createLocalJWKSet({ keys: [jwk] }));
});

describe("createVerifyToken", () => {
  it("accepts a correctly signed token for this project", async () => {
    await expect(verify(await mint(), env())).resolves.toEqual({ uid: "uid-1" });
  });

  it("rejects a valid signature from another Firebase project (wrong aud)", async () => {
    // Same signing key, different project id: the Netflix-project case.
    const token = await mint({ aud: "netflix-replica-02", iss: "https://securetoken.google.com/netflix-replica-02" });
    await expect(verify(token, env())).resolves.toEqual({ error: "invalid_token" });
  });

  it("rejects the wrong issuer", async () => {
    await expect(verify(await mint({ iss: "https://evil.example" }), env())).resolves.toEqual({
      error: "invalid_token",
    });
  });

  it("rejects an expired token", async () => {
    // Expiry is checked against the real clock, so anchor it to `Date.now()`.
    const expiredAt = Math.floor(Date.now() / 1000) - 60;
    await expect(verify(await mint({ exp: expiredAt }), env())).resolves.toEqual({
      error: "invalid_token",
    });
  });

  it("rejects a token with an unknown key id", async () => {
    await expect(verify(await mint({ kid: "not-a-known-kid" }), env())).resolves.toEqual({
      error: "invalid_token",
    });
  });

  it("rejects alg:none", async () => {
    await expect(verify(algNoneToken(), env())).resolves.toEqual({ error: "invalid_token" });
  });

  it("rejects a tampered signature", async () => {
    // Signed by another key but claiming the known kid.
    await expect(verify(await mint({ key: otherPrivateKey }), env())).resolves.toEqual({
      error: "invalid_token",
    });
  });

  it("rejects a token without a subject", async () => {
    await expect(verify(await mint({ sub: null }), env())).resolves.toEqual({
      error: "invalid_token",
    });
  });

  it("requires a verified email only when configured", async () => {
    const token = await mint({ emailVerified: false });
    await expect(verify(token, env())).resolves.toEqual({ uid: "uid-1" });
    await expect(verify(token, env({ REQUIRE_VERIFIED_EMAIL: "true" }))).resolves.toEqual({
      error: "email_not_verified",
    });
  });

  it("rejects everything when the project id is missing", async () => {
    await expect(verify(await mint(), env({ PROJECT_ID: "" }))).resolves.toEqual({
      error: "invalid_token",
    });
  });
});
