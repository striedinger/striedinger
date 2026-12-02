import type { OpentypeFont, OpentypeGlyph } from "opentype.js";

const pathCache = new WeakMap<OpentypeGlyph, string>();

/** A glyph's box in font units: as wide as the em or its advance, as tall as ascender to descender. */
export function getGlyphBox(font: OpentypeFont, glyph: OpentypeGlyph) {
  const width = Math.max(font.unitsPerEm, glyph.advanceWidth ?? 0);
  const height = Math.max(1, font.ascender - font.descender);
  return { width, height, offsetX: (width - (glyph.advanceWidth ?? 0)) / 2 };
}

/** The glyph's outline as SVG path data in its box, with the baseline at the ascender. */
export function getGlyphPathData(font: OpentypeFont, glyph: OpentypeGlyph) {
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
