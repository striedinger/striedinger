import { describe, expect, it } from "vitest";

import { defaultBackgroundDesign } from "./background-design";
import { createGrainPixels, getGrainSize } from "./grain-noise";

const noise = defaultBackgroundDesign.noise;

describe("grain noise", function () {
  it("is the same for the same seed and different for another", function () {
    expect(createGrainPixels(noise, 8, 8)).toEqual(createGrainPixels(noise, 8, 8));
    expect(createGrainPixels({ ...noise, seed: 8 }, 8, 8)).not.toEqual(
      createGrainPixels(noise, 8, 8),
    );
  });

  it("stays gray when monochrome and carries the opacity in alpha", function () {
    const pixels = createGrainPixels({ ...noise, colored: false, opacity: 50 }, 4, 4);
    for (let index = 0; index < pixels.length; index += 4) {
      expect(pixels[index]).toBe(pixels[index + 1]);
      expect(pixels[index + 1]).toBe(pixels[index + 2]);
      expect(pixels[index + 3]).toBe(128);
    }
  });

  it("makes grain finer as the frequency rises", function () {
    expect(getGrainSize(100)).toBe(1);
    expect(getGrainSize(1)).toBe(5);
  });
});
