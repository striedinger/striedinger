import type { JwtAlgorithm } from "./jwt-algorithms";

import { derTags, encodeDer, readDer, readDerChildren } from "./der";
import { getCurve, getImportParameters, getKeyFamily } from "./jwt-algorithms";

const textEncoder = new TextEncoder();

const rsaAlgorithmIdentifier = Uint8Array.from([
  0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
]);
const ecPublicKeyOid = Uint8Array.from([0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01]);
const curveOids = {
  "P-256": Uint8Array.from([0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07]),
  "P-384": Uint8Array.from([0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22]),
  "P-521": Uint8Array.from([0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x23]),
} as const;

class JwtKeyError extends Error {}

interface PemBlock {
  bytes: Uint8Array;
  label: string;
}

/** Reads the first PEM block, such as `-----BEGIN PUBLIC KEY-----`. */
function parsePem(text: string): PemBlock | null {
  const match = /-----BEGIN ([A-Z\d ]+)-----([\s\S]*?)-----END \1-----/.exec(text);
  if (!match) return null;
  try {
    const binary = atob((match[2] ?? "").replaceAll(/\s+/g, ""));
    return {
      label: match[1] ?? "",
      bytes: Uint8Array.from(binary, function readByte(character) {
        return character.codePointAt(0) ?? 0;
      }),
    };
  } catch {
    return null;
  }
}

/** Writes DER bytes as a PEM block with 64-character lines. */
function formatPem(label: string, bytes: ArrayBuffer | Uint8Array) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCodePoint(byte);
  const lines = btoa(binary).match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

function wrapRsaPublicKey(pkcs1: Uint8Array) {
  return encodeDer(
    derTags.sequence,
    rsaAlgorithmIdentifier,
    encodeDer(derTags.bitString, Uint8Array.of(0), pkcs1),
  );
}

function wrapPrivateKey(algorithmIdentifier: Uint8Array, privateKey: Uint8Array) {
  return encodeDer(
    derTags.sequence,
    encodeDer(derTags.integer, Uint8Array.of(0)),
    algorithmIdentifier,
    encodeDer(derTags.octetString, privateKey),
  );
}

function ecAlgorithmIdentifier(algorithm: JwtAlgorithm) {
  if (algorithm !== "ES256" && algorithm !== "ES384" && algorithm !== "ES512") {
    throw new JwtKeyError("EC keys need an ES algorithm");
  }
  return encodeDer(derTags.sequence, ecPublicKeyOid, curveOids[getCurve(algorithm)]);
}

/** The SubjectPublicKeyInfo inside an X.509 certificate. */
function readCertificatePublicKey(certificate: Uint8Array) {
  const root = readDer(certificate);
  const rootChildren = root ? readDerChildren(root.contents) : null;
  const tbs = rootChildren?.[0];
  const tbsChildren = tbs ? readDerChildren(tbs.contents) : null;
  if (!tbsChildren) throw new JwtKeyError("Unreadable certificate");
  const fields = tbsChildren[0]?.tag === 0xa0 ? tbsChildren.slice(1) : tbsChildren;
  const publicKey = fields[5];
  if (publicKey?.tag !== derTags.sequence) throw new JwtKeyError("Unreadable certificate");
  return publicKey.bytes;
}

const privateJwkMembers = new Set(["d", "p", "q", "dp", "dq", "qi", "oth"]);
const ignoredJwkMembers = new Set(["alg", "key_ops", "use", "ext"]);

function readJwk(text: string, keyId: string | undefined, isPrivate: boolean): JsonWebKey {
  const parsed = JSON.parse(text) as { keys?: JsonWebKey[] } & JsonWebKey;
  const candidates = Array.isArray(parsed.keys) ? parsed.keys : [parsed];
  const jwk =
    candidates.find(function matchesKeyId(candidate) {
      return keyId !== undefined && (candidate as { kid?: string }).kid === keyId;
    }) ?? candidates[0];
  if (!jwk) throw new JwtKeyError("Empty key set");
  return Object.fromEntries(
    Object.entries(jwk).filter(function keepMember([name]) {
      return !ignoredJwkMembers.has(name) && (isPrivate || !privateJwkMembers.has(name));
    }),
  ) as JsonWebKey;
}

async function importPublicFromPrivate(pkcs8: Uint8Array, algorithm: JwtAlgorithm) {
  const parameters = getImportParameters(algorithm);
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8.slice(), parameters, true, [
    "sign",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  const publicJwk = Object.fromEntries(
    Object.entries(jwk).filter(function keepPublic([name]) {
      return !privateJwkMembers.has(name) && !ignoredJwkMembers.has(name);
    }),
  );
  return crypto.subtle.importKey("jwk", publicJwk, parameters, true, ["verify"]);
}

function readPrivateKeyBytes(block: PemBlock, algorithm: JwtAlgorithm) {
  switch (block.label) {
    case "PRIVATE KEY":
      return block.bytes;
    case "RSA PRIVATE KEY":
      return wrapPrivateKey(rsaAlgorithmIdentifier, block.bytes);
    case "EC PRIVATE KEY":
      return wrapPrivateKey(ecAlgorithmIdentifier(algorithm), block.bytes);
    default:
      throw new JwtKeyError(`Unsupported PEM: ${block.label}`);
  }
}

/** Bytes of an HMAC secret, typed as text or as Base64. */
function readSecret(secret: string, isBase64: boolean) {
  if (!isBase64) return textEncoder.encode(secret);
  const standard = secret.trim().replaceAll("-", "+").replaceAll("_", "/");
  try {
    return Uint8Array.from(
      atob(standard.padEnd(Math.ceil(standard.length / 4) * 4, "=")),
      function readByte(character) {
        return character.codePointAt(0) ?? 0;
      },
    );
  } catch {
    throw new JwtKeyError("Invalid Base64 secret");
  }
}

interface KeyInput {
  algorithm: JwtAlgorithm;
  /** An HMAC secret, a PEM block, or a JWK or JWK set. */
  key: string;
  keyId?: string | undefined;
  secretIsBase64: boolean;
}

/**
 * Imports a key to verify signatures: an HMAC secret, a public key as SPKI or PKCS #1 PEM, an
 * X.509 certificate, a private key (its public half is used), or a JWK or JWK set.
 */
export async function importVerifyKey({ algorithm, key, keyId, secretIsBase64 }: KeyInput) {
  const parameters = getImportParameters(algorithm);
  const trimmed = key.trim();
  if (getKeyFamily(algorithm) === "hmac" && !trimmed.startsWith("{")) {
    return crypto.subtle.importKey("raw", readSecret(key, secretIsBase64), parameters, false, [
      "verify",
    ]);
  }
  if (trimmed.startsWith("{")) {
    return crypto.subtle.importKey("jwk", readJwk(trimmed, keyId, false), parameters, false, [
      "verify",
    ]);
  }
  const block = parsePem(trimmed);
  if (!block) throw new JwtKeyError("Unreadable key");
  switch (block.label) {
    case "PUBLIC KEY":
      return crypto.subtle.importKey("spki", block.bytes.slice(), parameters, false, ["verify"]);
    case "RSA PUBLIC KEY":
      return crypto.subtle.importKey("spki", wrapRsaPublicKey(block.bytes), parameters, false, [
        "verify",
      ]);
    case "CERTIFICATE":
      return crypto.subtle.importKey(
        "spki",
        readCertificatePublicKey(block.bytes).slice(),
        parameters,
        false,
        ["verify"],
      );
    default:
      return importPublicFromPrivate(readPrivateKeyBytes(block, algorithm), algorithm);
  }
}

/** Imports a key to sign with: an HMAC secret, a PKCS #8, PKCS #1, or SEC 1 PEM, or a JWK. */
export async function importSignKey({ algorithm, key, keyId, secretIsBase64 }: KeyInput) {
  const parameters = getImportParameters(algorithm);
  const trimmed = key.trim();
  if (getKeyFamily(algorithm) === "hmac" && !trimmed.startsWith("{")) {
    return crypto.subtle.importKey("raw", readSecret(key, secretIsBase64), parameters, false, [
      "sign",
    ]);
  }
  if (trimmed.startsWith("{")) {
    return crypto.subtle.importKey("jwk", readJwk(trimmed, keyId, true), parameters, false, [
      "sign",
    ]);
  }
  const block = parsePem(trimmed);
  if (!block) throw new JwtKeyError("Unreadable key");
  return crypto.subtle.importKey(
    "pkcs8",
    readPrivateKeyBytes(block, algorithm).slice(),
    parameters,
    false,
    ["sign"],
  );
}

/** A random HMAC secret as long as the hash, written in Base64url. */
export function generateSecret(algorithm: JwtAlgorithm) {
  const bytes = new Uint8Array(Number(algorithm.slice(2)) / 8);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** A new key pair for an asymmetric algorithm, as PKCS #8 and SPKI PEM. */
export async function generateKeyPair(algorithm: JwtAlgorithm) {
  const family = getKeyFamily(algorithm);
  const parameters =
    family === "rsa"
      ? {
          ...getImportParameters(algorithm),
          modulusLength: 2_048,
          publicExponent: Uint8Array.of(1, 0, 1),
        }
      : getImportParameters(algorithm);
  const keyPair = (await crypto.subtle.generateKey(parameters, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const [privateKey, publicKey] = await Promise.all([
    crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
    crypto.subtle.exportKey("spki", keyPair.publicKey),
  ]);
  return {
    privateKey: formatPem("PRIVATE KEY", privateKey),
    publicKey: formatPem("PUBLIC KEY", publicKey),
  };
}
