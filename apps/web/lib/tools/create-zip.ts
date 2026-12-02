import { zip, type Zippable } from "fflate";

interface ZipEntry {
  data: Blob | Uint8Array;
  /** The path inside the archive, such as `photos/cat.png`. */
  name: string;
}

/**
 * Bundles files into a ZIP archive off the main thread. Entries that are already compressed,
 * such as images and media, are stored as-is because deflating them again saves nothing.
 */
export async function createZip(entries: readonly ZipEntry[]): Promise<Blob> {
  const usedNames = new Set<string>();
  const files: Zippable = {};
  const contents = await Promise.all(entries.map(readEntryBytes));
  for (const [index, entry] of entries.entries()) {
    const name = createUniqueName(entry.name, usedNames);
    files[name] = [contents[index] ?? new Uint8Array(), { level: isCompressed(name) ? 0 : 6 }];
  }
  return new Promise(function zipFiles(resolve, reject) {
    zip(files, function finishZip(error, data) {
      if (error) {
        reject(error);
        return;
      }
      resolve(new Blob([data as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
    });
  });
}

async function readEntryBytes(entry: ZipEntry) {
  return entry.data instanceof Blob ? new Uint8Array(await entry.data.arrayBuffer()) : entry.data;
}

const compressedExtensions =
  /\.(?:png|jpe?g|webp|avif|gif|heic|mp4|webm|mov|m4a|mp3|ogg|opus|zip|gz|pdf|woff2?)$/i;

function isCompressed(name: string) {
  return compressedExtensions.test(name);
}

function createUniqueName(name: string, usedNames: Set<string>) {
  let candidate = name;
  let counter = 2;
  while (usedNames.has(candidate)) {
    const dotIndex = name.lastIndexOf(".");
    candidate =
      dotIndex > 0
        ? `${name.slice(0, dotIndex)} (${counter})${name.slice(dotIndex)}`
        : `${name} (${counter})`;
    counter += 1;
  }
  usedNames.add(candidate);
  return candidate;
}
