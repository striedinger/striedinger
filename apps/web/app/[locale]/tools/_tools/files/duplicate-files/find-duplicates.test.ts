import { describe, expect, it } from "vitest";

import {
  compareBlobs,
  findDuplicateGroups,
  findFirstDifference,
  hashBlob,
  wastedBytes,
} from "./find-duplicates";

async function textHash(blob: Blob) {
  return blob.text();
}

function file(name: string, content: string | Uint8Array<ArrayBuffer>) {
  return { name, blob: new Blob([content]) };
}

function selectBlob(item: { blob: Blob }) {
  return item.blob;
}

describe("findDuplicateGroups", function () {
  const big = new Uint8Array(70_000).fill(7);
  const bigVariant = new Uint8Array(70_000).fill(7);
  bigVariant[69_999] = 8;
  const items = [
    file("a.txt", "hello"),
    file("b.txt", "hello"),
    file("c.txt", "world"),
    file("d.bin", big),
    file("e.bin", big),
    file("f.bin", bigVariant),
    file("empty-1", ""),
    file("empty-2", ""),
    file("unique", "only one of me"),
  ];

  it("groups identical files and leaves out near misses", async function () {
    const hashedBlobs: number[] = [];
    const groups = await findDuplicateGroups(items, {
      hash: async function recordHash(blob) {
        hashedBlobs.push(blob.size);
        return textHash(blob);
      },
      includeEmpty: false,
      toBlob: selectBlob,
    });
    expect(
      groups.map(function selectNames(group) {
        return group.items.map(function selectName(item) {
          return item.name;
        });
      }),
    ).toEqual([
      ["d.bin", "e.bin"],
      ["a.txt", "b.txt"],
    ]);
    expect(groups.map(wastedBytes)).toEqual([70_000, 5]);
    expect(hashedBlobs).not.toContain(14);
  });

  it("can report empty files as duplicates", async function () {
    const groups = await findDuplicateGroups(items, {
      hash: textHash,
      includeEmpty: true,
      toBlob: selectBlob,
    });
    expect(
      groups.map(function describeGroup(group) {
        return [group.size, group.items.length];
      }),
    ).toContainEqual([0, 2]);
  });
});

describe("comparing files", function () {
  it("finds the first differing byte", async function () {
    expect(findFirstDifference(new Uint8Array([1, 2, 3]), new Uint8Array([1, 9, 3]))).toBe(1);
    expect(await compareBlobs(new Blob(["abcdef"]), new Blob(["abcdef"]))).toBeNull();
    expect(await compareBlobs(new Blob(["abcdef"]), new Blob(["abcXef"]))).toBe(3);
    expect(await compareBlobs(new Blob(["abc"]), new Blob(["abcdef"]))).toBe(3);
  });
});

function createLengthHasher() {
  let length = 0;
  return {
    init() {
      length = 0;
    },
    update(data: Uint8Array) {
      length += data.length;
    },
    digest() {
      return String(length);
    },
  };
}

describe("hashBlob", function () {
  it("hashes every chunk of a blob", async function () {
    await expect(hashBlob(new Blob([new Uint8Array(200_000)]), createLengthHasher())).resolves.toBe(
      "200000",
    );
  });

  it("stops reading once the scan is cancelled", async function () {
    await expect(
      hashBlob(new Blob([new Uint8Array(200_000)]), createLengthHasher(), function isCancelled() {
        return true;
      }),
    ).rejects.toThrow("cancelled");
  });
});
