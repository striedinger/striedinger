const textEncoder = new TextEncoder();
const strictDecoder = new TextDecoder("utf-8", { fatal: true });

/** Encodes bytes as unpadded Base64url, the alphabet JWTs use. */
export function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Decodes Base64url (or standard Base64), returning null for invalid input. */
function decodeBase64Url(text: string) {
  if (!/^[\w+/-]*={0,2}$/.test(text) || text.length % 4 === 1) return null;
  const standard = text.replaceAll("-", "+").replaceAll("_", "/").replace(/=+$/, "");
  try {
    return Uint8Array.from(
      atob(standard.padEnd(Math.ceil(standard.length / 4) * 4, "=")),
      function readByte(character) {
        return character.codePointAt(0) ?? 0;
      },
    );
  } catch {
    return null;
  }
}

export function encodeJsonPart(value: unknown) {
  return encodeBase64Url(textEncoder.encode(JSON.stringify(value)));
}

export type JwtDecodeError =
  | "part-count"
  | "encrypted"
  | "header-base64"
  | "header-json"
  | "payload-base64"
  | "payload-json"
  | "signature-base64";

interface DecodedJwt {
  header: Record<string, unknown>;
  payload: unknown;
  signature: Uint8Array;
  signingInput: string;
}

export type JwtDecodeResult =
  | { ok: true; token: DecodedJwt }
  | { ok: false; error: JwtDecodeError };

function parseJsonPart(part: string) {
  const bytes = decodeBase64Url(part);
  if (!bytes) return { ok: false as const, reason: "base64" as const };
  try {
    return { ok: true as const, value: JSON.parse(strictDecoder.decode(bytes)) as unknown };
  } catch {
    return { ok: false as const, reason: "json" as const };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Splits a compact JWS into its JSON header, JSON payload, and signature bytes. */
export function decodeJwt(token: string): JwtDecodeResult {
  const parts = token
    .trim()
    .replace(/^Bearer\s+/i, "")
    .split(".");
  if (parts.length === 5) return { ok: false, error: "encrypted" };
  const [headerPart, payloadPart, signaturePart] = parts;
  if (
    parts.length !== 3 ||
    headerPart === undefined ||
    payloadPart === undefined ||
    signaturePart === undefined
  ) {
    return { ok: false, error: "part-count" };
  }
  const header = parseJsonPart(headerPart);
  if (!header.ok)
    return { ok: false, error: header.reason === "base64" ? "header-base64" : "header-json" };
  if (!isRecord(header.value)) return { ok: false, error: "header-json" };
  const payload = parseJsonPart(payloadPart);
  if (!payload.ok) {
    return { ok: false, error: payload.reason === "base64" ? "payload-base64" : "payload-json" };
  }
  const signature = decodeBase64Url(signaturePart);
  if (!signature) return { ok: false, error: "signature-base64" };
  return {
    ok: true,
    token: {
      header: header.value,
      payload: payload.value,
      signature,
      signingInput: `${headerPart}.${payloadPart}`,
    },
  };
}
