import { describe, expect, it } from "vitest";

import { formatHex } from "./color";
import { createTintsAndShades } from "./tints-and-shades";

describe("createTintsAndShades", function () {
  it("steps evenly toward white and black", function () {
    const { tints, shades } = createTintsAndShades({ r: 1, g: 0, b: 0, alpha: 1 }, 3);
    expect(tints.map(formatHex)).toEqual(["#ffbfbf", "#ff8080", "#ff4040"]);
    expect(shades.map(formatHex)).toEqual(["#bf0000", "#800000", "#400000"]);
  });
});
