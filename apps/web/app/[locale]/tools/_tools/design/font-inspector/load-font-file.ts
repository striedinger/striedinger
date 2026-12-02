import type { OpentypeFont } from "opentype.js";

import {
  detectFontFormat,
  getMappedCodePoints,
  readFontMetadata,
  summarizeCoverage,
  type BlockCoverage,
  type FontFileFormat,
  type FontMetadata,
} from "./inspect-font";

export interface LoadedFont {
  coverage: BlockCoverage[];
  face: FontFace;
  /** The family the preview uses, registered with `document.fonts`. */
  family: string;
  fileName: string;
  fileSize: number;
  font: OpentypeFont | undefined;
  format: Exclude<FontFileFormat, "unknown">;
  metadata: FontMetadata | undefined;
}

const maxFontBytes = 50 * 1024 * 1024;

/**
 * Registers a font file for previewing and parses it with opentype.js, loaded on first use.
 * WOFF2 files only preview, because opentype.js cannot decompress them.
 */
export async function loadFontFile(file: File): Promise<LoadedFont> {
  if (file.size > maxFontBytes) throw new Error("The font file is too large.");
  const buffer = await file.arrayBuffer();
  const format = detectFontFormat(new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (format === "unknown") throw new Error("Not a font file.");
  const family = `font-inspector-${crypto.randomUUID()}`;
  const face = new FontFace(family, buffer.slice(0));
  await face.load();
  let font: OpentypeFont | undefined;
  if (format !== "woff2") {
    const { parse } = await import("opentype.js");
    try {
      font = parse(buffer);
    } catch {
      font = undefined;
    }
  }
  return {
    face,
    family,
    fileName: file.name,
    fileSize: file.size,
    format,
    font,
    metadata: font ? readFontMetadata(font) : undefined,
    coverage: font ? summarizeCoverage(getMappedCodePoints(font)) : [],
  };
}
