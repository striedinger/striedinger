import { describe, expect, it } from "vitest";

import {
  audioBitrate,
  bitrateForTargetSize,
  estimateFileSize,
  estimateVideoBitrate,
} from "./estimate-video-size";

describe("estimateVideoBitrate", function () {
  it("rises with quality and falls with more efficient codecs", function () {
    const small = estimateVideoBitrate("small", "avc", 1920, 1080, 30);
    const high = estimateVideoBitrate("high", "avc", 1920, 1080, 30);
    const hevc = estimateVideoBitrate("high", "hevc", 1920, 1080, 30);
    expect(small).toBeLessThan(high);
    expect(hevc).toBeLessThan(high);
    expect(high).toBeGreaterThan(4_000_000);
    expect(high).toBeLessThan(12_000_000);
  });
});

describe("bitrateForTargetSize", function () {
  it("leaves room for audio so the file lands on the target", function () {
    const videoBitrate = bitrateForTargetSize(10_000_000, 60, true);
    const size = estimateFileSize(videoBitrate, 60, true);
    expect(size).toBeLessThanOrEqual(10_000_000);
    expect(size).toBeGreaterThan(9_500_000);
    expect(videoBitrate + audioBitrate).toBeCloseTo((10_000_000 * 8 * 0.97) / 60, -1);
  });

  it("never goes below a usable minimum", function () {
    expect(bitrateForTargetSize(1000, 600, true)).toBe(80_000);
  });
});
