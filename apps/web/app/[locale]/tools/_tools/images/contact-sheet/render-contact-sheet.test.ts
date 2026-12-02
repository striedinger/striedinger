import { describe, expect, it } from "vitest";

import { getContrastingTextColor } from "./render-contact-sheet";

describe("getContrastingTextColor", function () {
  it("uses dark text on light backgrounds and light text on dark ones", function () {
    expect(getContrastingTextColor("#ffffff")).toBe("#1c1c1e");
    expect(getContrastingTextColor("#ffd60a")).toBe("#1c1c1e");
    expect(getContrastingTextColor("#000000")).toBe("#f2f2f7");
    expect(getContrastingTextColor("#0a84ff")).toBe("#f2f2f7");
  });
});
