import { zip, type Zippable } from "fflate";

interface ZipEntry {
  readonly data: Blob | Readonly<Uint8Array>;
  readonly name: string;
}

export async function createZip(entries: readonly ZipEntry[]): Promise<Blob> {
  const usedNames = new Set<string>();
  const files: Zippable = {};
  const contents = await Promise.all(
    entries.map(function mapReadEntryBytes<EntryValueType extends ZipEntry>(
      entryValue: Readonly<EntryValueType>,
    ) {
      return readEntryBytes(entryValue);
    }),
  );
  for (const [index, entry] of entries.entries()) {
    const name = createUniqueName(entry.name, usedNames);
    files[name] = [contents[index] ?? new Uint8Array(), { level: isCompressed(name) ? 0 : 6 }];
  }
  return new Promise(function zipFiles(resolve, reject) {
    zip(
      files,
      function finishZip(error: Readonly<Error> | null, data: Readonly<Uint8Array<ArrayBuffer>>) {
        if (error) {
          reject(error);
          return;
        }
        resolve(new Blob([data], { type: "application/zip" }));
      },
    );
  });
}

async function readEntryBytes<EntryType extends ZipEntry>(entry: Readonly<EntryType>) {
  const data: ZipEntry["data"] = entry.data;
  return data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
}

const compressedExtensions =
  /\.(?:png|jpe?g|webp|avif|gif|heic|mp4|webm|mov|m4a|mp3|ogg|opus|zip|gz|pdf|woff2?)$/iu;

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
