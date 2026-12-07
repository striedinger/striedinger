import { expect, it } from "vitest";

import { runComparison } from "./compare-engine";

it("measures similarity and pixel differences for sRGB images", async function () {
  const width = 32;
  const height = 32;
  const first = new Uint8ClampedArray(width * height * 4).fill(255);
  const second = first.slice();
  const identical = await runComparison({ first, height, kind: "load", second, width });
  expect(identical).toEqual({ kind: "load", similarity: 1 });

  for (let y = 8; y < 24; y++) {
    for (let x = 8; x < 24; x++) {
      const offset = (y * width + x) * 4;
      second.fill(0, offset, offset + 3);
    }
  }
  const changed = await runComparison({ first, height, kind: "load", second, width });
  expect(changed.kind).toBe("load");
  expect(changed).toHaveProperty("similarity");
  expect(changed).not.toHaveProperty("similarity", 1);

  const diff = await runComparison({ amplification: 1, kind: "diff", tolerance: 0 });
  expect(diff).toMatchObject({ differingPixels: 256, kind: "diff", totalPixels: width * height });
});
