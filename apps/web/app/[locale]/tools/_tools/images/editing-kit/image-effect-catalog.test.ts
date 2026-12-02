import { describe, expect, it } from "vitest";

import {
  applyImageEffect,
  getDefaultEffectValues,
  getEffectParams,
  imageEffectIds,
} from "./image-effect-catalog";

function createImage() {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let index = 0; index < data.length; index += 4) {
    data.set([(index * 7) % 256, (index * 3) % 256, (index * 11) % 256, 255], index);
  }
  return { data, width: 8, height: 8 };
}

describe("image effect catalog", function () {
  it("gives every effect defaults for all of its parameters and keeps alpha", function () {
    for (const effect of imageEffectIds) {
      const values = getDefaultEffectValues(effect);
      for (const param of getEffectParams(effect)) {
        expect(values[param.id]).toBe(param.defaultValue);
      }
      const image = createImage();
      applyImageEffect(image, effect, values);
      for (let index = 3; index < image.data.length; index += 4) {
        expect(image.data[index]).toBe(255);
      }
    }
  });

  it("leaves the image untouched at zero intensity", function () {
    const image = createImage();
    const before = Uint8ClampedArray.from(image.data);
    applyImageEffect(image, "sepia", { intensity: 0 });
    expect(image.data).toEqual(before);
  });

  it("scales pixel lengths down for previews", function () {
    const full = createImage();
    const preview = createImage();
    applyImageEffect(full, "pixelate", { pixelSize: 8 }, 1);
    applyImageEffect(preview, "pixelate", { pixelSize: 8 }, 0.25);
    const fullColors = new Set(Array.from(full.data));
    const previewColors = new Set(Array.from(preview.data));
    expect(previewColors.size).toBeGreaterThan(fullColors.size);
  });
});
