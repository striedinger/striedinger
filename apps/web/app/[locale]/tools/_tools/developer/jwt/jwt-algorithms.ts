export const jwtAlgorithms = [
  "HS256",
  "HS384",
  "HS512",
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
  "EdDSA",
] as const;

export type JwtAlgorithm = (typeof jwtAlgorithms)[number];

export type JwtKeyFamily = "hmac" | "rsa" | "ec" | "okp";

export function isJwtAlgorithm(value: unknown): value is JwtAlgorithm {
  return typeof value === "string" && (jwtAlgorithms as readonly string[]).includes(value);
}

export function getKeyFamily(algorithm: JwtAlgorithm): JwtKeyFamily {
  if (algorithm.startsWith("HS")) return "hmac";
  if (algorithm.startsWith("ES")) return "ec";
  if (algorithm === "EdDSA") return "okp";
  return "rsa";
}

function hashFor(algorithm: JwtAlgorithm) {
  return `SHA-${algorithm.slice(2)}`;
}

const curves = { ES256: "P-256", ES384: "P-384", ES512: "P-521" } as const;

export function getCurve(algorithm: "ES256" | "ES384" | "ES512") {
  return curves[algorithm];
}

/** The WebCrypto parameters to import a key for an algorithm. */
export function getImportParameters(
  algorithm: JwtAlgorithm,
): RsaHashedImportParams | EcKeyImportParams | HmacImportParams | Algorithm {
  switch (algorithm) {
    case "HS256":
    case "HS384":
    case "HS512":
      return { name: "HMAC", hash: hashFor(algorithm) };
    case "RS256":
    case "RS384":
    case "RS512":
      return { name: "RSASSA-PKCS1-v1_5", hash: hashFor(algorithm) };
    case "PS256":
    case "PS384":
    case "PS512":
      return { name: "RSA-PSS", hash: hashFor(algorithm) };
    case "ES256":
    case "ES384":
    case "ES512":
      return { name: "ECDSA", namedCurve: getCurve(algorithm) };
    case "EdDSA":
      return { name: "Ed25519" };
  }
}

/** The WebCrypto parameters to sign or verify with an algorithm. */
export function getSignParameters(algorithm: JwtAlgorithm): Algorithm | RsaPssParams | EcdsaParams {
  switch (algorithm) {
    case "PS256":
    case "PS384":
    case "PS512":
      return { name: "RSA-PSS", saltLength: Number(algorithm.slice(2)) / 8 };
    case "ES256":
    case "ES384":
    case "ES512":
      return { name: "ECDSA", hash: hashFor(algorithm) };
    case "HS256":
    case "HS384":
    case "HS512":
    case "RS256":
    case "RS384":
    case "RS512":
    case "EdDSA":
      return { name: getImportParameters(algorithm).name };
  }
}
