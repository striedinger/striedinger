const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function bytesToHex(bytes: Uint8Array) {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x80_00) {
    binary += String.fromCodePoint(...bytes.subarray(index, index + 0x80_00));
  }
  return btoa(binary);
}

/** Base64URL without padding, as used in JWTs and URLs. */
export function bytesToBase64Url(bytes: Uint8Array) {
  return bytesToBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Decodes Base64 or Base64URL, with or without padding and line breaks. */
export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  const normalized = text.replaceAll(/\s+/g, "").replaceAll("-", "+").replaceAll("_", "/");
  if (!/^[A-Za-z\d+/]*={0,2}$/.test(normalized) || normalized.length % 4 === 1) return undefined;
  try {
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1)
      bytes[index] = binary.codePointAt(index) ?? 0;
    return bytes;
  } catch {
    return undefined;
  }
}

/** RFC 4648 Base32, without padding unless asked. */
export function bytesToBase32(bytes: Uint8Array, padding = false) {
  let output = "";
  let buffer = 0;
  let bitCount = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      output += base32Alphabet.charAt((buffer >>> (bitCount - 5)) & 31);
      bitCount -= 5;
    }
    buffer &= (1 << bitCount) - 1;
  }
  if (bitCount > 0) output += base32Alphabet.charAt((buffer << (5 - bitCount)) & 31);
  return padding ? output.padEnd(Math.ceil(output.length / 8) * 8, "=") : output;
}

/** Decodes Base32, ignoring case, spaces, hyphens, and padding. */
export function base32ToBytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  const normalized = text
    .toUpperCase()
    .replaceAll(/[\s-]+/g, "")
    .replace(/=+$/, "");
  if (!normalized) return undefined;
  const bytes: number[] = [];
  let buffer = 0;
  let bitCount = 0;
  for (const character of normalized) {
    const value = base32Alphabet.indexOf(character);
    if (value === -1) return undefined;
    buffer = (buffer << 5) | value;
    bitCount += 5;
    if (bitCount >= 8) {
      bytes.push((buffer >>> (bitCount - 8)) & 255);
      bitCount -= 8;
    }
    buffer &= (1 << bitCount) - 1;
  }
  return new Uint8Array(bytes);
}

/** Random bytes from the browser's cryptographically secure generator. */
export function randomBytes(length: number) {
  return crypto.getRandomValues(new Uint8Array(length));
}
