import {
  formatOpenSshPrivateKey,
  formatPem,
  formatSshPublicKey,
  getSshFingerprint,
  sshKeyMaterialFromJwk,
} from "./openssh";

export const keyAlgorithms = [
  "ed25519",
  "ecdsa-p256",
  "ecdsa-p384",
  "ecdsa-p521",
  "rsa-2048",
  "rsa-3072",
  "rsa-4096",
] as const;

export type KeyAlgorithm = (typeof keyAlgorithms)[number];

export interface GeneratedKeyPair {
  algorithm: KeyAlgorithm;
  fingerprint: string;
  openSshPrivateKey: string;
  openSshPublicKey: string;
  pemPrivateKey: string;
  pemPublicKey: string;
  privateJwk: string;
  publicJwk: string;
}

function getGenerationParameters(
  algorithm: KeyAlgorithm,
): EcKeyGenParams | RsaHashedKeyGenParams | Algorithm {
  switch (algorithm) {
    case "ed25519":
      return { name: "Ed25519" };
    case "ecdsa-p256":
      return { name: "ECDSA", namedCurve: "P-256" };
    case "ecdsa-p384":
      return { name: "ECDSA", namedCurve: "P-384" };
    case "ecdsa-p521":
      return { name: "ECDSA", namedCurve: "P-521" };
    case "rsa-2048":
    case "rsa-3072":
    case "rsa-4096":
      return {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: Number(algorithm.slice(4)),
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      };
  }
}

/** Whether this browser's Web Crypto can create a key of the given kind. */
export async function isKeyAlgorithmSupported(algorithm: KeyAlgorithm) {
  if (algorithm !== "ed25519") return true;
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a signing key pair with Web Crypto and exports it as PEM (PKCS #8 and SPKI), JWK, and
 * OpenSSH. Nothing leaves the device.
 */
export async function generateKeyPair(
  algorithm: KeyAlgorithm,
  comment: string,
): Promise<GeneratedKeyPair> {
  const keyPair = (await crypto.subtle.generateKey(getGenerationParameters(algorithm), true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const [pkcs8, spki, privateJwk, publicJwk] = await Promise.all([
    crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
    crypto.subtle.exportKey("spki", keyPair.publicKey),
    crypto.subtle.exportKey("jwk", keyPair.privateKey),
    crypto.subtle.exportKey("jwk", keyPair.publicKey),
  ]);
  const material = sshKeyMaterialFromJwk(privateJwk);
  const [checkInteger = 0] = crypto.getRandomValues(new Uint32Array(1));
  return {
    algorithm,
    pemPrivateKey: formatPem(pkcs8, "PRIVATE KEY"),
    pemPublicKey: formatPem(spki, "PUBLIC KEY"),
    privateJwk: JSON.stringify(privateJwk, undefined, 2),
    publicJwk: JSON.stringify(publicJwk, undefined, 2),
    openSshPrivateKey: formatOpenSshPrivateKey(material, comment, checkInteger),
    openSshPublicKey: formatSshPublicKey(material, comment),
    fingerprint: await getSshFingerprint(material),
  };
}
