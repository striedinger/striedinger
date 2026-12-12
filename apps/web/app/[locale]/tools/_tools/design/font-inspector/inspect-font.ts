import type { OpentypeFont } from "opentype.js";

import { unicodeBlocks } from "./unicode-blocks";

interface FontAxis {
  readonly defaultValue: number;
  readonly maxValue: number;
  readonly minValue: number;
  readonly name: string;
  readonly tag: string;
}

export interface FontMetadata {
  readonly ascender: number;
  readonly axes: readonly FontAxis[];
  readonly copyright: string;
  readonly descender: number;
  readonly designer: string;
  readonly family: string;
  readonly features: readonly string[];
  readonly fullName: string;
  readonly glyphCount: number;
  readonly license: string;
  readonly licenseUrl: string;
  readonly manufacturer: string;
  readonly outlines: string;
  readonly subfamily: string;
  readonly unitsPerEm: number;
  readonly version: string;
  readonly weightClass: number | undefined;
}

export type FontFileFormat = "ttf" | "otf" | "woff" | "woff2" | "unknown";

export function detectFontFormat(bytes: Readonly<Uint8Array>): FontFileFormat {
  const signature = String.fromCodePoint(...bytes.subarray(0, 4));
  if (signature === "wOF2") return "woff2";
  if (signature === "wOFF") return "woff";
  if (signature === "OTTO") return "otf";
  if (signature === "\0\u0001\0\0" || signature === "true" || signature === "typ1") return "ttf";
  return "unknown";
}

function uniqueTags(
  lists: readonly Readonly<
    { readonly tag: string }[] | readonly { readonly tag: string }[] | undefined
  >[],
) {
  const tags = new Set<string>();
  for (const list of lists) for (const entry of list ?? []) tags.add(entry.tag);
  return [...tags].toSorted();
}

export function readFontMetadata<FontType extends OpentypeFont>(
  font: Readonly<FontType>,
): FontMetadata {
  function name(key: string) {
    return font.getEnglishName(key)?.trim() ?? "";
  }
  return {
    family: name("preferredFamily") || name("fontFamily"),
    subfamily: name("preferredSubfamily") || name("fontSubfamily"),
    fullName: name("fullName"),
    version: name("version"),
    designer: name("designer"),
    manufacturer: name("manufacturer"),
    license: name("license"),
    licenseUrl: name("licenseURL"),
    copyright: name("copyright"),
    unitsPerEm: font.unitsPerEm,
    ascender: font.ascender,
    descender: font.descender,
    glyphCount: font.numGlyphs,
    outlines: font.outlinesFormat === "cff" ? "CFF" : "TrueType",
    weightClass: font.tables.os2?.usWeightClass,
    axes: (font.tables.fvar?.axes ?? []).map(function readAxis(axis) {
      return {
        tag: axis.tag,
        name: axis.name?.["en"] ?? axis.tag,
        minValue: axis.minValue,
        defaultValue: axis.defaultValue,
        maxValue: axis.maxValue,
      };
    }),
    features: uniqueTags([font.tables.gsub?.features, font.tables.gpos?.features]),
  };
}

export function getMappedCodePoints<FontType extends OpentypeFont>(font: Readonly<FontType>) {
  return Object.keys(font.tables.cmap?.glyphIndexMap ?? {})
    .map(Number)
    .filter(function filterIsFinite(entryValue) {
      return Number.isFinite(entryValue);
    })
    .toSorted(function ascending(first, second) {
      return first - second;
    });
}

const blockSizes = new Map<number, number>();

function countAssigned(start: number, end: number) {
  const cached = blockSizes.get(start);
  if (cached !== undefined) return cached;
  let count = 0;
  for (let codePoint = start; codePoint <= end; codePoint += 1) {
    const character = String.fromCodePoint(codePoint);
    if (/\p{Assigned}/u.test(character) && !/\p{Cc}/u.test(character)) count += 1;
  }
  blockSizes.set(start, count);
  return count;
}

export interface BlockCoverage {
  readonly covered: number;
  readonly name: string;
  readonly start: number;
  readonly total: number;
}

export function summarizeCoverage(codePoints: readonly number[]): BlockCoverage[] {
  const coverage: BlockCoverage[] = [];
  for (const [start, end, name] of unicodeBlocks) {
    const covered = codePoints.filter(function isInBlock(codePoint) {
      return (
        codePoint >= start && codePoint <= end && !/\p{Cc}/u.test(String.fromCodePoint(codePoint))
      );
    }).length;
    if (covered === 0) continue;
    const total = Math.max(covered, countAssigned(start, end));
    coverage.push({ name, start, covered, total });
  }
  return coverage;
}

export function formatCodePoint(codePoint: number) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}
