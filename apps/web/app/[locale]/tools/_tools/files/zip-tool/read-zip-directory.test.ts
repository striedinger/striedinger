import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { canExtract, extractZipEntry, readZipDirectory, type ZipEntry } from "./read-zip-directory";

const encoder = new TextEncoder();

function createArchive() {
  const text = "The quick brown fox jumps over the lazy dog. ".repeat(40);
  return new Blob([
    zipSync({
      "docs/readme.txt": [
        encoder.encode(text),
        { level: 9, mtime: new Date(2024, 4, 6, 10, 20, 30) },
      ],
      "docs/raw.bin": [new Uint8Array([1, 2, 3, 4]), { level: 0 }],
      "empty/": new Uint8Array(),
      "../escape.txt": encoder.encode("nope"),
    }),
  ]);
}

describe("readZipDirectory", function () {
  it("lists entries with sizes, methods, dates, and unsafe paths", async function () {
    const entries = await readZipDirectory(createArchive());
    const byPath = new Map(
      entries.map(function pair(entry) {
        return [entry.path, entry];
      }),
    );
    const readme = findEntry(entries, "docs/readme.txt");
    expect(readme.size).toBe(1800);
    expect(readme.method).toBe(8);
    expect(readme.compressedSize).toBeLessThan(200);
    expect(new Date(readme.lastModified).getFullYear()).toBe(2024);
    expect(byPath.get("docs/raw.bin")?.method).toBe(0);
    expect(byPath.get("empty/")?.isDirectory).toBe(true);
    expect(byPath.get("../escape.txt")?.unsafe).toBe(true);
  });

  it("refuses files that are not ZIP archives", async function () {
    await expect(readZipDirectory(new Blob(["not a zip"]))).rejects.toThrow("not a ZIP");
  });
});

function findEntry(entries: readonly ZipEntry[], path: string) {
  const entry = entries.find(function hasPath(candidate) {
    return candidate.path === path;
  });
  if (!entry) throw new Error(`Missing ${path}`);
  return entry;
}

describe("extractZipEntry", function () {
  it("extracts stored and deflated entries but never unsafe ones", async function () {
    const archive = createArchive();
    const entries = await readZipDirectory(archive);
    const readme = findEntry(entries, "docs/readme.txt");
    const raw = findEntry(entries, "docs/raw.bin");
    expect(
      (await (await extractZipEntry(archive, readme)).text()).startsWith("The quick brown fox"),
    ).toBe(true);
    expect(new Uint8Array(await (await extractZipEntry(archive, raw)).arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
    expect(
      entries
        .filter(canExtract)
        .map(function selectPath(entry) {
          return entry.path;
        })
        .toSorted(),
    ).toEqual(["docs/raw.bin", "docs/readme.txt"]);
  });

  it("stops an entry that inflates past its listed size", async function () {
    const archive = createArchive();
    const readme = findEntry(await readZipDirectory(archive), "docs/readme.txt");
    await expect(extractZipEntry(archive, { ...readme, size: 100 })).rejects.toThrow(
      "larger than the archive says",
    );
  });
});
