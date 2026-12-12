import type { JwtAlgorithm } from "./jwt-algorithms";

import { isRecord } from "../../../../../../lib/values";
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
  readonly bytes: Readonly<Uint8Array>;
  readonly label: string;
}

function parsePem(text: string): PemBlock | null {
  const match = /-----BEGIN ([A-Z\d ]+)-----([\s\S]*?)-----END \1-----/u.exec(text);
  if (!match) return null;
  try {
    const binary = atob((match[2] ?? "").replaceAll(/\s+/gu, ""));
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

function formatPem(label: string, bytes: Readonly<ArrayBuffer | Uint8Array>) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCodePoint(byte);
  const lines = btoa(binary).match(/.{1,64}/gu) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

function wrapRsaPublicKey(pkcs1: Readonly<Uint8Array>) {
  return encodeDer(
    derTags.sequence,
    rsaAlgorithmIdentifier,
    encodeDer(derTags.bitString, Uint8Array.of(0), pkcs1),
  );
}

function wrapPrivateKey(
  algorithmIdentifier: Readonly<Uint8Array>,
  privateKey: Readonly<Uint8Array>,
) {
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

function readCertificatePublicKey(certificate: Readonly<Uint8Array>) {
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
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new JwtKeyError("Invalid key");
  const candidates = Array.isArray(parsed["keys"]) ? parsed["keys"].filter(isRecord) : [parsed];
  const jwk =
    candidates.find(function matchesKeyId(candidate: Readonly<Record<string, unknown>>) {
      return keyId !== undefined && candidate["kid"] === keyId;
    }) ?? candidates[0];
  if (!jwk) throw new JwtKeyError("Empty key set");
  return Object.fromEntries(
    Object.entries(jwk).filter(function keepMember([name]: readonly [string, unknown]) {
      return !ignoredJwkMembers.has(name) && (isPrivate || !privateJwkMembers.has(name));
    }),
  ) as JsonWebKey;
}

async function importPublicFromPrivate(pkcs8: Readonly<Uint8Array>, algorithm: JwtAlgorithm) {
  const parameters = getImportParameters(algorithm);
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8.slice(), parameters, true, [
    "sign",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  const publicJwk = Object.fromEntries(
    Object.entries(jwk).filter(function keepPublic([name]: readonly [string, unknown]) {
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
  readonly algorithm: JwtAlgorithm;
  readonly key: string;
  readonly keyId?: string | undefined;
  readonly secretIsBase64: boolean;
}

export function importVerifyKey({ algorithm, key, keyId, secretIsBase64 }: KeyInput) {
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

export function importSignKey({ algorithm, key, keyId, secretIsBase64 }: KeyInput) {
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

export function generateSecret(algorithm: JwtAlgorithm) {
  const bytes = new Uint8Array(Number(algorithm.slice(2)) / 8);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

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
  const keyPair = await crypto.subtle.generateKey(parameters, true, ["sign", "verify"]);
  if (!("privateKey" in keyPair)) throw new TypeError("Expected a key pair");
  const [privateKey, publicKey] = await Promise.all([
    crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
    crypto.subtle.exportKey("spki", keyPair.publicKey),
  ]);
  return {
    privateKey: formatPem("PRIVATE KEY", privateKey),
    publicKey: formatPem("PUBLIC KEY", publicKey),
  };
}
