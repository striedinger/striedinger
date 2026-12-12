import type { AsyncFlateStreamHandler } from "fflate";

import { processBatch } from "../../../../../../lib/batch";
import { sanitizeArchivePath } from "./archive-paths";

export interface ZipSource {
  readonly data: Blob;
  readonly lastModified?: number;
  readonly path: string;
}

interface ZipBlobsOptions {
  readonly level: number;
  readonly onProgress?: (processedBytes: number, totalBytes: number) => void;
  readonly signal?: AbortSignal;
}

const compressedExtensions =
  /\.(?:png|jpe?g|webp|avif|gif|heic|heif|jxl|mp4|m4v|webm|mov|mkv|m4a|mp3|aac|ogg|opus|flac|zip|gz|tgz|bz2|xz|zst|7z|rar|pdf|woff2?|docx|xlsx|pptx|epub|apk|jar)$/iu;

const earliestZipDate = new Date(1980, 0, 2).getTime();

export async function zipBlobs<Props extends ZipBlobsOptions>(
  sources: readonly ZipSource[],
  { level, onProgress, signal }: Readonly<Props>,
): Promise<Blob> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import("fflate");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const state: { failure: Error | null; finished: boolean } = {
    failure: null,
    finished: false,
  };
  const onData: AsyncFlateStreamHandler = function collectChunk(
    error: Readonly<Error> | null,
    chunk: Readonly<Uint8Array<ArrayBuffer>>,
    final,
  ) {
    if (error) state.failure = error;
    else chunks.push(chunk);
    if (final) state.finished = true;
  };
  const archive = new Zip(onData);
  const usedPaths = new Set<string>();
  const totalBytes = sources.reduce(function addSize(sum, source) {
    return sum + source.data.size;
  }, 0);
  let processedBytes = 0;

  for await (const source of processBatch(sources)) {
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
    signal?.throwIfAborted();
    for await (const value of source.data.stream()) {
      signal?.throwIfAborted();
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
  return (
    ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const)[Math.min(9, Math.max(1, Math.round(level))) - 1] ?? 1
  );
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
