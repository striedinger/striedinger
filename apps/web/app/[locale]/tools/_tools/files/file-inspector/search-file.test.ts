import { describe, expect, it } from "vitest";

import { searchBlob } from "./search-file";

describe("searchBlob", function () {
  it("finds a pattern within a range of a blob", async function () {
    const blob = new Blob(["abcXYZabcXYZ"]);
    const needle = new TextEncoder().encode("XYZ");
    expect(await searchBlob(blob, needle, 0)).toBe(3);
    expect(await searchBlob(blob, needle, 4)).toBe(9);
    expect(await searchBlob(blob, needle, 4, 10)).toBeNull();
  });
});
