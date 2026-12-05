import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";

import { jwtAlgorithms, type JwtAlgorithm } from "./jwt-algorithms";
import { decodeJwt } from "./jwt-codec";
import { generateKeyPair, generateSecret } from "./jwt-keys";
import { signJwt, verifyJwt } from "./jwt-sign";

const payload = { sub: "1234567890", name: "Zoë", iat: 1_516_239_022 };

async function createKeys(algorithm: JwtAlgorithm) {
  if (algorithm.startsWith("HS")) {
    const secret = generateSecret(algorithm);
    return { signKey: secret, verifyKey: secret };
  }
  const pair = await generateKeyPair(algorithm);
  return { signKey: pair.privateKey, verifyKey: pair.publicKey };
}

describe("JWT", function () {
  it("verifies the well-known HS256 example token", async function () {
    const token =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    expect(decodeJwt(token)).toMatchObject({
      ok: true,
      token: { header: { alg: "HS256", typ: "JWT" }, payload: { name: "John Doe" } },
    });
    await expect(verifyJwt(token, "your-256-bit-secret", false)).resolves.toBe("valid");
    await expect(verifyJwt(token, "wrong secret", false)).resolves.toBe("invalid");
  });

  it.each(jwtAlgorithms)(
    "signs and verifies %s, and rejects tampering",
    async function (algorithm) {
      const { signKey, verifyKey } = await createKeys(algorithm);
      const token = await signJwt({
        algorithm,
        header: { typ: "JWT" },
        key: signKey,
        payload,
        secretIsBase64: false,
      });
      expect(decodeJwt(token)).toMatchObject({
        ok: true,
        token: { header: { alg: algorithm }, payload },
      });
      await expect(verifyJwt(token, verifyKey, false)).resolves.toBe("valid");
      const [header, , signature] = token.split(".");
      const tampered = `${header}.${btoa(JSON.stringify({ ...payload, admin: true })).replaceAll("=", "")}.${signature}`;
      await expect(verifyJwt(tampered, verifyKey, false)).resolves.toBe("invalid");
    },
  );

  it("verifies with the public half of a private key, a JWK set, and legacy PEM formats", async function () {
    const rsa = generateKeyPairSync("rsa", {
      modulusLength: 2_048,
      publicKeyEncoding: { type: "pkcs1", format: "pem" },
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
    });
    const token = await signJwt({
      algorithm: "RS256",
      header: { kid: "two" },
      key: rsa.privateKey,
      payload,
      secretIsBase64: false,
    });
    await expect(verifyJwt(token, rsa.publicKey, false)).resolves.toBe("valid");
    await expect(verifyJwt(token, rsa.privateKey, false)).resolves.toBe("valid");

    const ec = generateKeyPairSync("ec", {
      namedCurve: "P-384",
      publicKeyEncoding: { type: "spki", format: "jwk" },
      privateKeyEncoding: { type: "sec1", format: "pem" },
    });
    const ecToken = await signJwt({
      algorithm: "ES384",
      header: { kid: "two" },
      key: ec.privateKey,
      payload,
      secretIsBase64: false,
    });
    const keySet = JSON.stringify({
      keys: [
        { kty: "EC", crv: "P-384", kid: "one", x: "AA", y: "AA" },
        { ...ec.publicKey, kid: "two", alg: "ES384", use: "sig" },
      ],
    });
    await expect(verifyJwt(ecToken, keySet, false)).resolves.toBe("valid");
  });

  it("accepts Base64 HMAC secrets and reports unsigned and malformed tokens", async function () {
    const token = await signJwt({
      algorithm: "HS256",
      header: {},
      key: "c2VjcmV0",
      payload,
      secretIsBase64: true,
    });
    await expect(verifyJwt(token, "secret", false)).resolves.toBe("valid");
    await expect(verifyJwt("eyJhbGciOiJub25lIn0.e30.", "", false)).resolves.toBe("unsigned");
    expect(decodeJwt("a.b")).toEqual({ ok: false, error: "part-count" });
    expect(decodeJwt("a.b.c.d.e")).toEqual({ ok: false, error: "encrypted" });
    expect(decodeJwt("eyJhbGciOi.e30.")).toEqual({ ok: false, error: "header-json" });
  });
});
