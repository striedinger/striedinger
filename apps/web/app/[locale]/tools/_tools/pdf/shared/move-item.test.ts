import { describe, expect, it } from "vitest";

import { moveItem } from "./move-item";

describe("moveItem", function () {
  it("moves an item earlier or later", function () {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
  });
});
