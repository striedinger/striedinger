import { describe, expect, it } from "vitest";

import type { ZipEntry } from "./read-zip-directory";

import { buildZipTree, getParentPath, listFilesBelow } from "./zip-tree";

function entry(path: string, size = 10): ZipEntry {
  return {
    compressedSize: size,
    encrypted: false,
    isDirectory: path.endsWith("/"),
    lastModified: 0,
    localHeaderOffset: 0,
    method: 8,
    path,
    size,
    unsafe: path.startsWith("../"),
  };
}

describe("buildZipTree", function () {
  it("creates implicit folders and totals sizes up the tree", function () {
    const tree = buildZipTree([
      entry("a/b/c.txt", 5),
      entry("a/d.txt", 7),
      entry("e/"),
      entry("../x.txt"),
    ]);
    expect(tree.get("")?.folders).toEqual(["a/", "e/"]);
    expect(tree.get("a/")?.folders).toEqual(["a/b/"]);
    expect(tree.get("a/")?.size).toBe(12);
    expect(tree.get("")?.fileCount).toBe(2);
    expect(tree.get("e/")?.fileCount).toBe(0);
    expect(
      listFilesBelow(tree, "a/").map(function selectPath(file) {
        return file.path;
      }),
    ).toEqual(["a/d.txt", "a/b/c.txt"]);
  });

  it("finds parent folders", function () {
    expect(getParentPath("a/b/c.txt")).toBe("a/b/");
    expect(getParentPath("a/")).toBe("");
    expect(getParentPath("top.txt")).toBe("");
  });
});
