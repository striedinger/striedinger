import { base64ToBytes, bytesToBase64 } from "../shared/byte-encoding";

/**
 * Self-describing format (all integers big-endian):
 * magic `LOCALAES` · version (1) · KDF (1 = PBKDF2-HMAC-SHA256) · iterations (u32) ·
 * salt length (u8) · salt · chunk size (u32) · nonce prefix (8 bytes), then each chunk's
 * AES-256-GCM ciphertext and tag. Chunk `i` uses IV `nonce prefix ‖ u32(i)` and authenticates
 * the header, `u32(i)`, and a final-chunk flag, so reordered, dropped, or appended chunks fail.
 */
const magic = new TextEncoder().encode("LOCALAES");
const formatVersion = 1;
const pbkdf2Sha256 = 1;
const tagLength = 16;
const saltLength = 16;
const noncePrefixLength = 8;

const defaultIterations = 600_000;
const defaultChunkSize = 1_048_576;
/** Files are processed in chunks, but the result still has to fit in memory. */
export const maximumFileSize = 2 * 1_073_741_824;

const minimumIterations = 10_000;
const maximumIterations = 10_000_000;
const minimumChunkSize = 1_024;
const maximumChunkSize = 67_108_864;

export type EncryptionErrorReason = "format" | "unsupported" | "password" | "corrupted";

/** Why decryption failed, so the interface can explain it. */
export class EncryptionError extends Error {
  readonly reason: EncryptionErrorReason;

  constructor(reason: EncryptionErrorReason) {
    super(reason);
    this.reason = reason;
    this.name = "EncryptionError";
  }
}

interface Header {
  bytes: Uint8Array<ArrayBuffer>;
  chunkSize: number;
  iterations: number;
  noncePrefix: Uint8Array<ArrayBuffer>;
  salt: Uint8Array<ArrayBuffer>;
}

export type ProgressListener = (processedBytes: number, totalBytes: number) => void;

function writeHeader(
  iterations: number,
  chunkSize: number,
  salt: Uint8Array,
  noncePrefix: Uint8Array,
) {
  const bytes = new Uint8Array(magic.length + 1 + 1 + 4 + 1 + salt.length + 4 + noncePrefix.length);
  const view = new DataView(bytes.buffer);
  bytes.set(magic, 0);
  let offset = magic.length;
  view.setUint8(offset, formatVersion);
  view.setUint8(offset + 1, pbkdf2Sha256);
  view.setUint32(offset + 2, iterations);
  view.setUint8(offset + 6, salt.length);
  offset += 7;
  bytes.set(salt, offset);
  offset += salt.length;
  view.setUint32(offset, chunkSize);
  bytes.set(noncePrefix, offset + 4);
  return bytes;
}

/** Whether bytes start with this format's magic number. */
function hasEncryptionMagic(bytes: Uint8Array) {
  return (
    bytes.length >= magic.length &&
    magic.every(function matches(byte, index) {
      return bytes[index] === byte;
    })
  );
}

function readHeader(bytes: Uint8Array): Header {
  if (!hasEncryptionMagic(bytes) || bytes.length < magic.length + 7) {
    throw new EncryptionError("format");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = magic.length;
  if (view.getUint8(offset) !== formatVersion || view.getUint8(offset + 1) !== pbkdf2Sha256) {
    throw new EncryptionError("unsupported");
  }
  const iterations = view.getUint32(offset + 2);
  const headerSaltLength = view.getUint8(offset + 6);
  offset += 7;
  const headerLength = offset + headerSaltLength + 4 + noncePrefixLength;
  if (bytes.length < headerLength) throw new EncryptionError("format");
  const chunkSize = view.getUint32(offset + headerSaltLength);
  if (
    iterations < minimumIterations ||
    iterations > maximumIterations ||
    chunkSize < minimumChunkSize ||
    chunkSize > maximumChunkSize ||
    headerSaltLength < 8
  ) {
    throw new EncryptionError("unsupported");
  }
  return {
    bytes: bytes.slice(0, headerLength),
    iterations,
    chunkSize,
    salt: bytes.slice(offset, offset + headerSaltLength),
    noncePrefix: bytes.slice(headerLength - noncePrefixLength, headerLength),
  };
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function chunkParameters(header: Header, index: number, isFinal: boolean) {
  const iv = new Uint8Array(12);
  iv.set(header.noncePrefix, 0);
  new DataView(iv.buffer).setUint32(8, index);
  const additionalData = new Uint8Array(header.bytes.length + 5);
  additionalData.set(header.bytes, 0);
  new DataView(additionalData.buffer).setUint32(header.bytes.length, index);
  additionalData[header.bytes.length + 4] = isFinal ? 1 : 0;
  return { name: "AES-GCM", iv, additionalData, tagLength: tagLength * 8 } as const;
}

/** Encrypts a blob with a password into this format, one chunk at a time. */
export async function encryptBlob(
  data: Blob,
  password: string,
  options: { chunkSize?: number; iterations?: number; onProgress?: ProgressListener } = {},
) {
  const iterations = options.iterations ?? defaultIterations;
  const chunkSize = options.chunkSize ?? defaultChunkSize;
  const salt = crypto.getRandomValues(new Uint8Array(saltLength));
  const noncePrefix = crypto.getRandomValues(new Uint8Array(noncePrefixLength));
  const headerBytes = writeHeader(iterations, chunkSize, salt, noncePrefix);
  const header: Header = { bytes: headerBytes, iterations, chunkSize, salt, noncePrefix };
  const key = await deriveKey(password, salt, iterations);
  const chunkCount = Math.max(1, Math.ceil(data.size / chunkSize));
  const parts: BlobPart[] = [headerBytes];
  for (let index = 0; index < chunkCount; index += 1) {
    const start = index * chunkSize;
    // oxlint-disable-next-line no-await-in-loop -- chunks are processed one at a time so memory stays bounded and progress is reported in order
    const plain = await data.slice(start, start + chunkSize).arrayBuffer();
    // oxlint-disable-next-line no-await-in-loop -- chunks are processed one at a time so memory stays bounded and progress is reported in order
    const sealed = await crypto.subtle.encrypt(
      chunkParameters(header, index, index === chunkCount - 1),
      key,
      plain,
    );
    parts.push(sealed);
    options.onProgress?.(Math.min(data.size, start + chunkSize), data.size);
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

/** Decrypts a blob in this format, failing on a wrong password or any change to the data. */
export async function decryptBlob(data: Blob, password: string, onProgress?: ProgressListener) {
  const header = readHeader(new Uint8Array(await data.slice(0, 512).arrayBuffer()));
  const body = data.slice(header.bytes.length);
  if (body.size < tagLength) throw new EncryptionError("corrupted");
  const key = await deriveKey(password, header.salt, header.iterations);
  const sealedChunkSize = header.chunkSize + tagLength;
  const chunkCount = Math.ceil(body.size / sealedChunkSize);
  const parts: BlobPart[] = [];
  for (let index = 0; index < chunkCount; index += 1) {
    const start = index * sealedChunkSize;
    // oxlint-disable-next-line no-await-in-loop -- chunks are processed one at a time so memory stays bounded and progress is reported in order
    const sealed = await body.slice(start, start + sealedChunkSize).arrayBuffer();
    if (sealed.byteLength < tagLength) throw new EncryptionError("corrupted");
    try {
      parts.push(
        // oxlint-disable-next-line no-await-in-loop -- chunks are processed one at a time so memory stays bounded and progress is reported in order
        await crypto.subtle.decrypt(
          chunkParameters(header, index, index === chunkCount - 1),
          key,
          sealed,
        ),
      );
    } catch {
      throw new EncryptionError(index === 0 ? "password" : "corrupted");
    }
    onProgress?.(Math.min(body.size, start + sealedChunkSize), body.size);
  }
  return new Blob(parts);
}

/** Encrypts text into Base64 of this format. */
export async function encryptText(text: string, password: string, iterations?: number) {
  const sealed = await encryptBlob(
    new Blob([text]),
    password,
    iterations === undefined ? {} : { iterations },
  );
  return bytesToBase64(new Uint8Array(await sealed.arrayBuffer()));
}

/** Whether text looks like Base64 of this format. */
export function isEncryptedText(text: string) {
  const bytes = base64ToBytes(text.trim().slice(0, 64));
  return bytes !== undefined && hasEncryptionMagic(bytes);
}

/** Decrypts Base64 text written by `encryptText`. */
export async function decryptText(text: string, password: string) {
  const bytes = base64ToBytes(text.trim());
  if (!bytes) throw new EncryptionError("format");
  const plain = await decryptBlob(new Blob([bytes]), password);
  return new TextDecoder("utf-8", { fatal: false }).decode(await plain.arrayBuffer());
}
