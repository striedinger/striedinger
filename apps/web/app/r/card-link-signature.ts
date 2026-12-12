import { getUpstashRestCredentials } from "../../lib/upstash-rest-credentials";
import "server-only";

import { hasText } from "../../lib/values";

const keyDerivationLabel = "card-link-v1";
const textEncoder = new TextEncoder();

export function canonicalizeCardTarget(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export async function createCardLinkPath(canonicalTargetUrl: string): Promise<string> {
  const query = new URLSearchParams({ url: canonicalTargetUrl });
  const signature = await signCardLink(canonicalTargetUrl);
  if (hasText(signature)) query.set("sig", signature);

  return `/r?${query.toString()}`;
}

async function signCardLink(canonicalTargetUrl: string): Promise<string | undefined> {
  const signingKey = await getSigningKey();
  if (!signingKey) return undefined;

  const signature = await crypto.subtle.sign(
    "HMAC",
    signingKey,
    textEncoder.encode(canonicalTargetUrl),
  );
  return Buffer.from(signature).toString("base64url");
}

export async function isValidCardLinkSignature(
  canonicalTargetUrl: string,
  signature: string,
): Promise<boolean> {
  const signingKey = await getSigningKey();
  if (!signingKey) return false;

  return crypto.subtle.verify(
    "HMAC",
    signingKey,
    Buffer.from(signature, "base64url"),
    textEncoder.encode(canonicalTargetUrl),
  );
}

async function getSigningKey(): Promise<CryptoKey | undefined> {
  const secret = process.env.CARD_LINK_SECRET ?? getUpstashRestCredentials()?.token;
  if (!hasText(secret)) return undefined;

  const secretKey = await importHmacKey(textEncoder.encode(secret), ["sign"]);
  const derivedKey = await crypto.subtle.sign(
    "HMAC",
    secretKey,
    textEncoder.encode(keyDerivationLabel),
  );
  return importHmacKey(derivedKey, ["sign", "verify"]);
}

function importHmacKey(keyBytes: BufferSource, usages: readonly KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, usages);
}
