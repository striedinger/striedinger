import { processBatch, range } from "../../../../../../lib/batch";
import { base64ToBytes, bytesToBase64 } from "../shared/byte-encoding";

const magic = new TextEncoder().encode("LOCALAES");
const formatVersion = 1;
const pbkdf2Sha256 = 1;
const tagLength = 16;
const saltLength = 16;
const noncePrefixLength = 8;

const defaultIterations = 600_000;
const defaultChunkSize = 1_048_576;
export const maximumFileSize = 2 * 1_073_741_824;

const minimumIterations = 10_000;
const maximumIterations = 10_000_000;
const minimumChunkSize = 1_024;
const maximumChunkSize = 67_108_864;

export type EncryptionErrorReason = "format" | "unsupported" | "password" | "corrupted";

export class EncryptionError extends Error {
  readonly reason: EncryptionErrorReason;

  constructor(reason: EncryptionErrorReason) {
    super(reason);
    this.reason = reason;
    this.name = "EncryptionError";
  }
}

interface Header {
  readonly bytes: Readonly<Uint8Array<ArrayBuffer>>;
  readonly chunkSize: number;
  readonly iterations: number;
  readonly noncePrefix: Readonly<Uint8Array<ArrayBuffer>>;
  readonly salt: Readonly<Uint8Array<ArrayBuffer>>;
}

export type ProgressListener = (processedBytes: number, totalBytes: number) => void;

function writeHeader(
  iterations: number,
  chunkSize: number,
  salt: Readonly<Uint8Array>,
  noncePrefix: Readonly<Uint8Array>,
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

function hasEncryptionMagic(bytes: Readonly<Uint8Array>) {
  return (
    bytes.length >= magic.length &&
    magic.every(function matches(byte, index) {
      return bytes[index] === byte;
    })
  );
}

function readHeader(bytes: Readonly<Uint8Array>): Header {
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

async function deriveKey(
  password: string,
  salt: Readonly<Uint8Array<ArrayBuffer>>,
  iterations: number,
) {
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

export async function encryptBlob(
  data: Blob,
  password: string,
  options: {
    readonly chunkSize?: number;
    readonly iterations?: number;
    readonly onProgress?: ProgressListener;
  } = {},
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
  for await (const index of processBatch(range(0, chunkCount))) {
    const start = index * chunkSize;

    const plain = await data.slice(start, start + chunkSize).arrayBuffer();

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

export async function decryptBlob(data: Blob, password: string, onProgress?: ProgressListener) {
  const header = readHeader(new Uint8Array(await data.slice(0, 512).arrayBuffer()));
  const body = data.slice(header.bytes.length);
  if (body.size < tagLength) throw new EncryptionError("corrupted");
  const key = await deriveKey(password, header.salt, header.iterations);
  const sealedChunkSize = header.chunkSize + tagLength;
  const chunkCount = Math.ceil(body.size / sealedChunkSize);
  const parts: BlobPart[] = [];
  for await (const index of processBatch(range(0, chunkCount))) {
    const start = index * sealedChunkSize;

    const sealed = await body.slice(start, start + sealedChunkSize).arrayBuffer();
    if (sealed.byteLength < tagLength) throw new EncryptionError("corrupted");
    try {
      parts.push(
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

export async function encryptText(text: string, password: string, iterations?: number) {
  const sealed = await encryptBlob(
    new Blob([text]),
    password,
    iterations === undefined ? {} : { iterations },
  );
  return bytesToBase64(new Uint8Array(await sealed.arrayBuffer()));
}

export function isEncryptedText(text: string) {
  const bytes = base64ToBytes(text.trim().slice(0, 64));
  return bytes !== undefined && hasEncryptionMagic(bytes);
}

export async function decryptText(text: string, password: string) {
  const bytes = base64ToBytes(text.trim());
  if (!bytes) throw new EncryptionError("format");
  const plain = await decryptBlob(new Blob([bytes]), password);
  return new TextDecoder("utf-8", { fatal: false }).decode(await plain.arrayBuffer());
}
