import { describe, expect, it } from "vitest";

import {
  packSprites,
  spriteLayouts,
  type PlacedSprite,
  type SpriteSheetLayout,
} from "./pack-sprites";
import {
  createSpriteCss,
  createSpriteNames,
  createTexturePackerAtlas,
} from "./sprite-sheet-output";

const sizes = [
  { width: 64, height: 64 },
  { width: 32, height: 48 },
  { width: 100, height: 20 },
  { width: 16, height: 16 },
  { width: 40, height: 90 },
  { width: 24, height: 24 },
  { width: 70, height: 30 },
];

function overlaps(first: PlacedSprite, second: PlacedSprite, padding: number) {
  return (
    first.x < second.x + second.width + padding &&
    second.x < first.x + first.width + padding &&
    first.y < second.y + second.height + padding &&
    second.y < first.y + first.height + padding
  );
}

function expectValidLayout(layout: SpriteSheetLayout, padding: number) {
  expect(layout.sprites).toHaveLength(sizes.length);
  for (const [index, sprite] of layout.sprites.entries()) {
    expect(sprite.index).toBe(index);
    expect(sprite).toMatchObject(sizes[index] ?? {});
    expect(sprite.x).toBeGreaterThanOrEqual(padding);
    expect(sprite.y).toBeGreaterThanOrEqual(padding);
    expect(sprite.x + sprite.width + padding).toBeLessThanOrEqual(layout.width);
    expect(sprite.y + sprite.height + padding).toBeLessThanOrEqual(layout.height);
    for (const other of layout.sprites.slice(index + 1)) {
      expect(overlaps(sprite, other, padding)).toBe(false);
    }
  }
}

describe("packSprites", function () {
  for (const layout of spriteLayouts) {
    it(`keeps sprites apart and inside the sheet in the ${layout} layout`, function () {
      const packed = packSprites(sizes, { layout, padding: 2, powerOfTwo: false });
      expect(packed.sprites).toHaveLength(sizes.length);
      expectValidLayout(packed, 2);
    });
  }

  it("packs tighter than a grid", function () {
    const packed = packSprites(sizes, { layout: "packed", padding: 0, powerOfTwo: false });
    const grid = packSprites(sizes, { layout: "grid", padding: 0, powerOfTwo: false });
    expect(packed.width * packed.height).toBeLessThan(grid.width * grid.height);
  });

  it("rounds the sheet up to powers of two", function () {
    const layout = packSprites(sizes, { layout: "row", padding: 0, powerOfTwo: true });
    expect(layout.width).toBe(512);
    expect(layout.height).toBe(128);
  });
});

describe("sprite outputs", function () {
  const layout = packSprites(
    [
      { width: 32, height: 32 },
      { width: 32, height: 32 },
    ],
    { layout: "row", padding: 0, powerOfTwo: false },
  );

  it("makes unique, valid class names", function () {
    expect(createSpriteNames(["Arrow Left.png", "arrow-left.svg", "1.png", "Ünïcode.png"])).toEqual(
      ["arrow-left", "arrow-left-2", "s-1", "unicode"],
    );
  });

  it("writes background positions scaled for high-density sheets", function () {
    const css = createSpriteCss(layout, ["a", "b"], "sprites.png", 2);
    expect(css).toContain("background-size: 32px 16px;");
    expect(css).toContain(
      ".sprite-b {\n  width: 16px;\n  height: 16px;\n  background-position: -16px 0px;",
    );
  });

  it("writes a TexturePacker hash atlas", function () {
    const atlas = JSON.parse(
      createTexturePackerAtlas(layout, ["a.png", "b.png"], "sprites.png", 1),
    ) as {
      frames: Record<string, { frame: unknown }>;
      meta: { size: unknown };
    };
    expect(atlas.frames["b.png"]?.frame).toEqual({ x: 32, y: 0, w: 32, h: 32 });
    expect(atlas.meta.size).toEqual({ w: 64, h: 32 });
  });
});
