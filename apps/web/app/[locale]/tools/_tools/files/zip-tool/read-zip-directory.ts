import { isUnsafeArchivePath } from "../shared/archive-paths";

/** One entry of a ZIP archive's central directory. */
export interface ZipEntry {
  compressedSize: number;
  /** Whether the entry is encrypted, which this tool cannot extract. */
  encrypted: boolean;
  isDirectory: boolean;
  lastModified: number;
  localHeaderOffset: number;
  /** 0 is stored, 8 is deflate; other methods are listed but not extracted. */
  method: number;
  path: string;
  size: number;
  /** The path is absolute or climbs out with `..`, so the entry is never extracted. */
  unsafe: boolean;
}

class ZipFormatError extends Error {}

const endOfCentralDirectorySignature = 0x06_05_4b_50;
const zip64LocatorSignature = 0x07_06_4b_50;
const zip64EndSignature = 0x06_06_4b_50;
const centralFileHeaderSignature = 0x02_01_4b_50;
const maxCommentLength = 65_535;

/**
 * Reads a ZIP archive's central directory from the end of the file, including ZIP64
 * archives, without reading any file data, so archives of any size open quickly.
 */
export async function readZipDirectory(archive: Blob): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, archive.size - (22 + maxCommentLength));
  const tail = await readView(archive, tailStart, archive.size);
  const endOffset = findSignatureBackwards(tail, endOfCentralDirectorySignature, 22);
  if (endOffset === -1) throw new ZipFormatError("This is not a ZIP archive.");

  let entryCount = tail.getUint16(endOffset + 10, true);
  let directorySize = tail.getUint32(endOffset + 12, true);
  let directoryOffset = tail.getUint32(endOffset + 16, true);

  const locatorOffset = endOffset - 20;
  if (locatorOffset >= 0 && tail.getUint32(locatorOffset, true) === zip64LocatorSignature) {
    const zip64EndOffset = Number(tail.getBigUint64(locatorOffset + 8, true));
    const zip64End = await readView(archive, zip64EndOffset, zip64EndOffset + 56);
    if (zip64End.getUint32(0, true) !== zip64EndSignature) {
      throw new ZipFormatError("The ZIP64 directory is damaged.");
    }
    entryCount = Number(zip64End.getBigUint64(32, true));
    directorySize = Number(zip64End.getBigUint64(40, true));
    directoryOffset = Number(zip64End.getBigUint64(48, true));
  }

  if (directoryOffset + directorySize > archive.size) {
    throw new ZipFormatError("The archive is incomplete.");
  }
  const directory = await readView(archive, directoryOffset, directoryOffset + directorySize);
  return parseCentralDirectory(directory, entryCount);
}

function parseCentralDirectory(directory: DataView, entryCount: number) {
  const entries: ZipEntry[] = [];
  const bytes = new Uint8Array(directory.buffer, directory.byteOffset, directory.byteLength);
  let position = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (position + 46 > directory.byteLength) break;
    if (directory.getUint32(position, true) !== centralFileHeaderSignature) {
      throw new ZipFormatError("The archive's directory is damaged.");
    }
    const flags = directory.getUint16(position + 8, true);
    const method = directory.getUint16(position + 10, true);
    const dosTime = directory.getUint16(position + 12, true);
    const dosDate = directory.getUint16(position + 14, true);
    let compressedSize = directory.getUint32(position + 20, true);
    let size = directory.getUint32(position + 24, true);
    const nameLength = directory.getUint16(position + 28, true);
    const extraLength = directory.getUint16(position + 30, true);
    const commentLength = directory.getUint16(position + 32, true);
    let localHeaderOffset = directory.getUint32(position + 42, true);
    const nameStart = position + 46;
    const path = decodeName(
      bytes.subarray(nameStart, nameStart + nameLength),
      (flags & 0x08_00) !== 0,
    );
    let lastModified = fromDosDateTime(dosDate, dosTime);

    let extraPosition = nameStart + nameLength;
    const extraEnd = extraPosition + extraLength;
    while (extraPosition + 4 <= extraEnd) {
      const headerId = directory.getUint16(extraPosition, true);
      const dataSize = directory.getUint16(extraPosition + 2, true);
      let field = extraPosition + 4;
      if (headerId === 0x00_01) {
        if (size === 0xff_ff_ff_ff) {
          size = Number(directory.getBigUint64(field, true));
          field += 8;
        }
        if (compressedSize === 0xff_ff_ff_ff) {
          compressedSize = Number(directory.getBigUint64(field, true));
          field += 8;
        }
        if (localHeaderOffset === 0xff_ff_ff_ff) {
          localHeaderOffset = Number(directory.getBigUint64(field, true));
        }
      } else if (headerId === 0x54_55 && dataSize >= 5 && (directory.getUint8(field) & 1) === 1) {
        lastModified = directory.getUint32(field + 1, true) * 1000;
      }
      extraPosition += 4 + dataSize;
    }

    entries.push({
      compressedSize,
      encrypted: (flags & 1) === 1,
      isDirectory: path.endsWith("/"),
      lastModified,
      localHeaderOffset,
      method,
      path,
      size,
      unsafe: isUnsafeArchivePath(path),
    });
    position = extraEnd + commentLength;
  }
  return entries;
}

async function readView(blob: Blob, start: number, end: number) {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

function findSignatureBackwards(view: DataView, signature: number, minimumLength: number) {
  for (let offset = view.byteLength - minimumLength; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === signature) return offset;
  }
  return -1;
}

function decodeName(bytes: Uint8Array, isUtf8: boolean) {
  if (isUtf8) return new TextDecoder().decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function fromDosDateTime(date: number, time: number) {
  const year = 1980 + (date >> 9);
  const month = ((date >> 5) & 0x0f) - 1;
  const day = date & 0x1f;
  const hours = time >> 11;
  const minutes = (time >> 5) & 0x3f;
  const seconds = (time & 0x1f) * 2;
  return new Date(year, Math.max(0, month), Math.max(1, day), hours, minutes, seconds).getTime();
}

/** Whether this tool can extract the entry: unencrypted, stored or deflated, and safe. */
export function canExtract(entry: ZipEntry) {
  return (
    !entry.encrypted &&
    !entry.unsafe &&
    !entry.isDirectory &&
    (entry.method === 0 || entry.method === 8)
  );
}

/**
 * Stops a decompressed stream that grows past the size the directory declared, so a crafted
 * entry cannot inflate into gigabytes behind a small listed size.
 */
function limitByteCount(maximumBytes: number) {
  let byteCount = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      byteCount += chunk.byteLength;
      if (byteCount > maximumBytes) {
        throw new ZipFormatError("The entry is larger than the archive says.");
      }
      controller.enqueue(chunk);
    },
  });
}

/**
 * Extracts one entry as a blob, never larger than its listed size. Deflated data streams through the browser's decompressor, so
 * large entries are never held in memory twice.
 */
export async function extractZipEntry(archive: Blob, entry: ZipEntry): Promise<Blob> {
  const header = await readView(archive, entry.localHeaderOffset, entry.localHeaderOffset + 30);
  if (header.getUint32(0, true) !== 0x04_03_4b_50) {
    throw new ZipFormatError("The entry's header is damaged.");
  }
  const dataStart =
    entry.localHeaderOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const compressed = archive.slice(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return compressed;
  if (entry.method !== 8) throw new ZipFormatError("This compression method is not supported.");
  if (typeof DecompressionStream === "function") {
    const stream = compressed
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"))
      .pipeThrough(limitByteCount(entry.size));
    return new Response(stream).blob();
  }
  const { inflateSync } = await import("fflate");
  const inflated = inflateSync(new Uint8Array(await compressed.arrayBuffer()), {
    out: new Uint8Array(entry.size),
  });
  return new Blob([inflated as Uint8Array<ArrayBuffer>]);
}
