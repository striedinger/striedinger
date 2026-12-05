import { describe, expect, it } from "vitest";

import { findSocialSize } from "../shared/social-sizes";
import { findContentBox } from "./draw-social-image";

describe("findContentBox", function () {
  it("keeps text out of the bands a story's interface covers", function () {
    const box = findContentBox(findSocialSize("instagram-story"));
    expect(box.y).toBeCloseTo(250);
    expect(box.height).toBeCloseTo(1330);
    expect(box.width).toBe(1080);
  });

  it("keeps text inside the YouTube banner's area that every device shows", function () {
    const box = findContentBox(findSocialSize("youtube-banner"));
    expect(box.width).toBeCloseTo(1235);
    expect(box.height).toBeCloseTo(338);
    expect(box.x).toBeCloseTo((2560 - 1235) / 2);
  });

  it("uses the whole image when nothing covers it", function () {
    expect(findContentBox(findSocialSize("open-graph"))).toEqual({
      x: 0,
      y: 0,
      width: 1200,
      height: 630,
    });
  });
});
