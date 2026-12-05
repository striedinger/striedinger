import type { AsyncFlateStreamHandler } from "fflate";

import { sanitizeArchivePath } from "./archive-paths";

export interface ZipSource {
  data: Blob;
  lastModified?: number;
  /** The path inside the archive, such as `photos/cat.png`, or `photos/` for an empty folder. */
  path: string;
}

interface ZipBlobsOptions {
  /** Deflate level from 0 (store) to 9. Files that are already compressed are always stored. */
  level: number;
  onProgress?: (processedBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}

const compressedExtensions =
  /\.(?:png|jpe?g|webp|avif|gif|heic|heif|jxl|mp4|m4v|webm|mov|mkv|m4a|mp3|aac|ogg|opus|flac|zip|gz|tgz|bz2|xz|zst|7z|rar|pdf|woff2?|docx|xlsx|pptx|epub|apk|jar)$/i;

const earliestZipDate = new Date(1980, 0, 2).getTime();

/**
 * Builds a ZIP archive from blobs, reading each one in chunks so large files never have to be
 * held twice, and yielding between chunks so the page stays responsive.
 */
export async function zipBlobs(
  sources: readonly ZipSource[],
  { level, onProgress, signal }: ZipBlobsOptions,
): Promise<Blob> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import("fflate");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const state: { failure: Error | null; finished: boolean } = { failure: null, finished: false };
  const onData: AsyncFlateStreamHandler = function collectChunk(error, chunk, final) {
    if (error) state.failure = error;
    else chunks.push(chunk as Uint8Array<ArrayBuffer>);
    if (final) state.finished = true;
  };
  const archive = new Zip(onData);
  const usedPaths = new Set<string>();
  const totalBytes = sources.reduce(function addSize(sum, source) {
    return sum + source.data.size;
  }, 0);
  let processedBytes = 0;

  for (const source of sources) {
    signal?.throwIfAborted();
    const isFolder = source.path.endsWith("/");
    const cleanPath = sanitizeArchivePath(source.path) || "file";
    const path = isFolder ? `${cleanPath}/` : createUniquePath(cleanPath, usedPaths);
    const entry =
      isFolder || level === 0 || compressedExtensions.test(path)
        ? new ZipPassThrough(path)
        : new ZipDeflate(path, { level: clampLevel(level) });
    entry.mtime = Math.max(earliestZipDate, source.lastModified ?? Date.now());
    archive.add(entry);
    const reader = source.data.stream().getReader();
    for (;;) {
      signal?.throwIfAborted();
      // oxlint-disable-next-line no-await-in-loop -- Chunks are read in order so each file streams into the archive.
      const { done, value } = await reader.read();
      if (done) break;
      entry.push(value);
      processedBytes += value.byteLength;
      onProgress?.(processedBytes, totalBytes);
    }
    entry.push(new Uint8Array(), true);
    if (state.failure) throw state.failure;
  }
  archive.end();
  if (state.failure) throw state.failure;
  if (!state.finished) throw new Error("The archive could not be finished.");
  return new Blob(chunks, { type: "application/zip" });
}

function clampLevel(level: number) {
  return Math.min(9, Math.max(1, Math.round(level))) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
}

function createUniquePath(path: string, usedPaths: Set<string>) {
  let candidate = path;
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    const slashIndex = path.lastIndexOf("/");
    const dotIndex = path.lastIndexOf(".");
    candidate =
      dotIndex > slashIndex + 1
        ? `${path.slice(0, dotIndex)} (${counter})${path.slice(dotIndex)}`
        : `${path} (${counter})`;
    counter += 1;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}
