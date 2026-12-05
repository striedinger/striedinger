import type { JwtAlgorithm } from "./jwt-algorithms";

import { getSignParameters, isJwtAlgorithm } from "./jwt-algorithms";
import { decodeJwt, encodeBase64Url, encodeJsonPart } from "./jwt-codec";
import { importSignKey, importVerifyKey } from "./jwt-keys";

const textEncoder = new TextEncoder();

interface SignOptions {
  algorithm: JwtAlgorithm;
  /** Extra header members, such as `kid`; `alg` is always the algorithm. */
  header: Record<string, unknown>;
  key: string;
  payload: unknown;
  secretIsBase64: boolean;
}

/** Signs a payload into a compact JWS with WebCrypto. */
export async function signJwt({ algorithm, header, key, payload, secretIsBase64 }: SignOptions) {
  const keyId = typeof header["kid"] === "string" ? header["kid"] : undefined;
  const cryptoKey = await importSignKey({ algorithm, key, keyId, secretIsBase64 });
  const signingInput = `${encodeJsonPart({ ...header, alg: algorithm })}.${encodeJsonPart(payload)}`;
  const signature = await crypto.subtle.sign(
    getSignParameters(algorithm),
    cryptoKey,
    textEncoder.encode(signingInput),
  );
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export type JwtVerification = "valid" | "invalid" | "unsigned" | "unsupported-algorithm";

/** Checks a token's signature with the algorithm its header names. */
export async function verifyJwt(
  token: string,
  key: string,
  secretIsBase64: boolean,
): Promise<JwtVerification> {
  const decoded = decodeJwt(token);
  if (!decoded.ok) return "invalid";
  const algorithm = decoded.token.header["alg"];
  if (algorithm === "none") return "unsigned";
  if (!isJwtAlgorithm(algorithm)) return "unsupported-algorithm";
  const keyId = decoded.token.header["kid"];
  const cryptoKey = await importVerifyKey({
    algorithm,
    key,
    keyId: typeof keyId === "string" ? keyId : undefined,
    secretIsBase64,
  });
  const isValid = await crypto.subtle.verify(
    getSignParameters(algorithm),
    cryptoKey,
    decoded.token.signature.slice(),
    textEncoder.encode(decoded.token.signingInput),
  );
  return isValid ? "valid" : "invalid";
}
