import { describe, expect, it } from "vitest";

import { estimatePixelWidth, findHashtags, findMentions } from "./platform-limits";

describe("platform helpers", function () {
  it("estimates the rendered width of a search title", function () {
    expect(estimatePixelWidth("iiii", 20)).toBe(18);
    expect(estimatePixelWidth("WWWW", 20)).toBe(76);
    expect(estimatePixelWidth("東京", 20)).toBe(40);
  });

  it("finds hashtags and mentions but not anchors or emails", function () {
    expect(findHashtags("#Sunset over #paris_2024, see page#3 and #123")).toEqual([
      "Sunset",
      "paris_2024",
    ]);
    expect(findMentions("thanks @ana.b and me@example.com")).toEqual(["ana.b"]);
  });
});
