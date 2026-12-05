import { describe, expect, it } from "vitest";

import { addRecentColor, createRandomColor } from "./random-color";

describe("createRandomColor", function () {
  const current = { h: 200, s: 0.4, v: 0.5, alpha: 0.5 };

  it("keeps locked channels and makes the color opaque", function () {
    const color = createRandomColor(current, { hue: true, saturation: true }, function half() {
      return 0.5;
    });
    expect(color).toEqual({ h: 200, s: 0.4, v: 0.625, alpha: 1 });
  });

  it("randomizes unlocked channels", function () {
    const color = createRandomColor(current, { hue: false, saturation: false }, function one() {
      return 0.25;
    });
    expect(color.h).toBe(90);
    expect(color.s).toBe(0.25);
  });
});

describe("addRecentColor", function () {
  it("moves repeats to the front and caps the list", function () {
    const many = Array.from({ length: 12 }, function createHex(_, index) {
      return `#00000${index.toString(16)}`;
    });
    const updated = addRecentColor(many, "#000003");
    expect(updated[0]).toBe("#000003");
    expect(updated).toHaveLength(12);
    expect(addRecentColor(many, "#ffffff")).not.toContain("#00000b");
  });
});
