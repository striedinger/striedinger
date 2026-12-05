import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parse } from "opentype.js";
import { describe, expect, it } from "vitest";

import {
  detectFontFormat,
  formatCodePoint,
  getMappedCodePoints,
  readFontMetadata,
  summarizeCoverage,
} from "./inspect-font";

async function loadLiberationSans() {
  const packagePath = createRequire(import.meta.url).resolve("pdfjs-dist/package.json");
  const file = await readFile(
    join(dirname(packagePath), "standard_fonts", "LiberationSans-Regular.ttf"),
  );
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
}

function bytes(text: string) {
  return Uint8Array.from(text, function toByte(character) {
    return character.codePointAt(0) ?? 0;
  });
}

describe("detectFontFormat", function () {
  it("reads the file signature", function () {
    expect(detectFontFormat(bytes("wOF2...."))).toBe("woff2");
    expect(detectFontFormat(bytes("wOFF...."))).toBe("woff");
    expect(detectFontFormat(bytes("OTTO...."))).toBe("otf");
    expect(detectFontFormat(Uint8Array.of(0, 1, 0, 0, 9))).toBe("ttf");
    expect(detectFontFormat(bytes("%PDF"))).toBe("unknown");
  });
});

describe("summarizeCoverage", function () {
  it("counts covered and assigned characters per block", function () {
    const printableAscii = Array.from({ length: 95 }, function createCodePoint(_, index) {
      return 0x20 + index;
    });
    const [basicLatin, ...rest] = summarizeCoverage([...printableAscii, 0x0e01, 0x00]);
    expect(basicLatin).toEqual({ name: "Basic Latin", start: 0, covered: 95, total: 95 });
    expect(rest).toEqual([{ name: "Thai", start: 0x0e00, covered: 1, total: 87 }]);
  });
});

describe("formatCodePoint", function () {
  it("pads to four hex digits", function () {
    expect(formatCodePoint(0x41)).toBe("U+0041");
    expect(formatCodePoint(0x1f600)).toBe("U+1F600");
  });
});

describe("readFontMetadata", function () {
  it("reads names, metrics, features, and coverage from a TrueType font", async function () {
    const buffer = await loadLiberationSans();
    expect(detectFontFormat(new Uint8Array(buffer))).toBe("ttf");
    const font = parse(buffer);
    const metadata = readFontMetadata(font);
    expect(metadata.family).toBe("Liberation Sans");
    expect(metadata.subfamily).toBe("Regular");
    expect(metadata.unitsPerEm).toBe(2048);
    expect(metadata.weightClass).toBe(400);
    expect(metadata.outlines).toBe("TrueType");
    expect(metadata.glyphCount).toBeGreaterThan(500);
    expect(getMappedCodePoints(font)).toContain(0x41);
    expect(summarizeCoverage(getMappedCodePoints(font))[0]?.name).toBe("Basic Latin");
  });
});
