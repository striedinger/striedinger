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
  readonly coverage: readonly BlockCoverage[];
  readonly face: FontFace;
  readonly family: string;
  readonly fileName: string;
  readonly fileSize: number;
  readonly font: OpentypeFont | undefined;
  readonly format: Exclude<FontFileFormat, "unknown">;
  readonly metadata: FontMetadata | undefined;
}

const maxFontBytes = 50 * 1024 * 1024;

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
