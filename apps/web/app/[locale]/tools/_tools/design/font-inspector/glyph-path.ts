import type { OpentypeFont, OpentypeGlyph } from "opentype.js";

const pathCache = new WeakMap<OpentypeGlyph, string>();

export function getGlyphBox<FontType extends OpentypeFont>(
  font: Readonly<FontType>,
  glyph: Readonly<OpentypeGlyph>,
) {
  const width = Math.max(font.unitsPerEm, glyph.advanceWidth ?? 0);
  const height = Math.max(1, font.ascender - font.descender);
  return { width, height, offsetX: (width - (glyph.advanceWidth ?? 0)) / 2 };
}

export function getGlyphPathData<FontType extends OpentypeFont>(
  font: Readonly<FontType>,
  glyph: Readonly<OpentypeGlyph>,
) {
  const cached = pathCache.get(glyph);
  if (cached !== undefined) return cached;
  const { offsetX } = getGlyphBox(font, glyph);
  let path = "";
  try {
    path = glyph.getPath(offsetX, font.ascender, font.unitsPerEm).toPathData({ decimalPlaces: 1 });
  } catch {}
  pathCache.set(glyph, path);
  return path;
}
