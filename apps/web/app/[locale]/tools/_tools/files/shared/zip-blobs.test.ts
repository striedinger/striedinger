import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { zipBlobs } from "./zip-blobs";

describe("zipBlobs", function () {
  it("writes files with safe, unique paths that unzip to the same bytes", async function () {
    const archive = await zipBlobs(
      [
        { path: "../notes/a.txt", data: new Blob(["hello hello hello"]) },
        { path: "notes/a.txt", data: new Blob(["second"]) },
        { path: "photo.png", data: new Blob([new Uint8Array([1, 2, 3])]) },
      ],
      { level: 6 },
    );
    const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
    expect(Object.keys(files).toSorted()).toEqual(["notes/a (2).txt", "notes/a.txt", "photo.png"]);
    expect(new TextDecoder().decode(files["notes/a.txt"])).toBe("hello hello hello");
    expect(files["photo.png"]).toEqual(new Uint8Array([1, 2, 3]));
  });
});
