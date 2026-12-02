import type { PlacedSprite, SpriteSheetLayout } from "./pack-sprites";

/** Turns file names into unique CSS class names, such as `icon-arrow-left`. */
export function createSpriteNames(fileNames: readonly string[]) {
  const used = new Map<string, number>();
  return fileNames.map(function toName(fileName) {
    const base =
      fileName
        .replace(/\.[^.]+$/, "")
        .normalize("NFKD")
        .replaceAll(/\p{M}/gu, "")
        .toLowerCase()
        .replaceAll(/[^a-z\d]+/g, "-")
        .replaceAll(/^-+|-+$/g, "") || "sprite";
    const safe = /^\d/.test(base) ? `s-${base}` : base;
    const count = used.get(safe) ?? 0;
    used.set(safe, count + 1);
    return count === 0 ? safe : `${safe}-${count + 1}`;
  });
}

function toCssPixels(value: number, scale: number) {
  return `${Number((value / scale).toFixed(3))}px`;
}

/**
 * CSS classes that show each sprite with `background-position`. With a scale above 1, the sheet
 * is treated as a high-density image and every length is divided by it.
 */
export function createSpriteCss(
  layout: SpriteSheetLayout,
  names: readonly string[],
  imageName: string,
  scale: number,
) {
  const rules = [
    `.sprite {\n  display: inline-block;\n  background-image: url("${imageName}");\n  background-repeat: no-repeat;\n  background-size: ${toCssPixels(layout.width, scale)} ${toCssPixels(layout.height, scale)};\n}`,
    ...layout.sprites.map(function createRule(sprite: PlacedSprite) {
      const position =
        sprite.x === 0 && sprite.y === 0
          ? "0 0"
          : `${toCssPixels(-sprite.x, scale)} ${toCssPixels(-sprite.y, scale)}`;
      return `.sprite-${names[sprite.index] ?? sprite.index} {\n  width: ${toCssPixels(sprite.width, scale)};\n  height: ${toCssPixels(sprite.height, scale)};\n  background-position: ${position};\n}`;
    }),
  ];
  return rules.join("\n\n");
}

/** A JSON atlas in TexturePacker's hash format, which most game engines read. */
export function createTexturePackerAtlas(
  layout: SpriteSheetLayout,
  fileNames: readonly string[],
  imageName: string,
  scale: number,
) {
  const frames = Object.fromEntries(
    layout.sprites.map(function describeFrame(sprite) {
      return [
        fileNames[sprite.index] ?? String(sprite.index),
        {
          frame: { x: sprite.x, y: sprite.y, w: sprite.width, h: sprite.height },
          rotated: false,
          trimmed: false,
          spriteSourceSize: { x: 0, y: 0, w: sprite.width, h: sprite.height },
          sourceSize: { w: sprite.width, h: sprite.height },
        },
      ];
    }),
  );
  return JSON.stringify(
    {
      frames,
      meta: {
        image: imageName,
        format: "RGBA8888",
        size: { w: layout.width, h: layout.height },
        scale: String(scale),
      },
    },
    null,
    2,
  );
}
