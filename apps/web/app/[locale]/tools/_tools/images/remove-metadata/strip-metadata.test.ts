import { describe, expect, it, vi } from "vitest";

import { crc32 } from "../generators-shared/crc32";
import { cleanImageFile, ImageTooLargeToRotateError } from "./clean-image-file";
import { joinBytes } from "./metadata-report";
import { detectStrippableFormat, stripMetadata } from "./strip-metadata";
import { createPngChunk } from "./strip-png-metadata";
import { readTiffSummary } from "./tiff-summary";

const decodedSize = vi.hoisted(function createDecodedSize() {
  return { height: 1, width: 1 };
});

vi.mock(import("../../../../../../lib/tools/images"), async function mockDecoding(importOriginal) {
  const original = await importOriginal();
  return {
    ...original,
    loadImageBitmap() {
      return Promise.resolve({ ...decodedSize, close() {} } as ImageBitmap);
    },
  };
});

const keepAll = { keepColorProfile: true, keepOrientation: true };
const keepNothing = { keepColorProfile: false, keepOrientation: false };

function ascii(text: string) {
  return new TextEncoder().encode(text);
}

function createTiff({ orientation, withGps }: { orientation: number; withGps: boolean }) {
  const entries = withGps ? 2 : 1;
  const bytes = new Uint8Array(8 + 2 + entries * 12 + 4);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x49_49);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  view.setUint16(8, entries, true);
  view.setUint16(10, 0x01_12, true);
  view.setUint16(12, 3, true);
  view.setUint32(14, 1, true);
  view.setUint16(18, orientation, true);
  if (withGps) {
    view.setUint16(22, 0x88_25, true);
    view.setUint16(24, 4, true);
    view.setUint32(26, 1, true);
    view.setUint32(30, 26, true);
  }
  return bytes;
}

function jpegSegment(marker: number, payload: Uint8Array) {
  const length = payload.length + 2;
  return joinBytes([new Uint8Array([0xff, marker, length >> 8, length & 0xff]), payload]);
}

const entropyData = new Uint8Array([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]);
const quantizationTable = jpegSegment(0xdb, new Uint8Array([0, 1, 2, 3]));
const frameHeader = jpegSegment(0xc0, new Uint8Array([8, 0, 1, 0, 1, 1, 1, 0x11, 0]));
const scanHeader = jpegSegment(0xda, new Uint8Array([1, 1, 0, 0, 63, 0]));
const jfif = jpegSegment(
  0xe0,
  joinBytes([ascii("JFIF\0"), new Uint8Array([1, 1, 0, 0, 1, 0, 1, 0, 0])]),
);
const icc = jpegSegment(0xe2, joinBytes([ascii("ICC_PROFILE\0"), new Uint8Array([1, 1, 9, 9])]));

function createJpeg(orientation: number) {
  return joinBytes([
    new Uint8Array([0xff, 0xd8]),
    jfif,
    jpegSegment(0xe1, joinBytes([ascii("Exif\0\0"), createTiff({ orientation, withGps: true })])),
    jpegSegment(0xe1, ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")),
    icc,
    jpegSegment(0xed, ascii("Photoshop 3.0\0IPTC")),
    jpegSegment(0xfe, ascii("Shot by me")),
    quantizationTable,
    frameHeader,
    scanHeader,
    entropyData,
    new Uint8Array([0xff, 0xd9]),
    ascii("trailing"),
  ]);
}

function kinds(blocks: readonly { kind: string }[]) {
  return blocks.map(function selectKind(block) {
    return block.kind;
  });
}

describe("detectStrippableFormat", function () {
  it("recognizes JPEG, PNG, and WebP signatures", function () {
    expect(detectStrippableFormat(createJpeg(1))).toBe("jpeg");
    expect(detectStrippableFormat(createPng(1))).toBe("png");
    expect(detectStrippableFormat(createWebp(1))).toBe("webp");
    expect(detectStrippableFormat(ascii("GIF89a"))).toBeUndefined();
  });
});

describe("stripping JPEG metadata", function () {
  it("removes metadata segments and keeps the image data byte for byte", function () {
    const result = stripMetadata(createJpeg(1), "jpeg", keepNothing);
    expect(result.bytes).toEqual(
      joinBytes([
        new Uint8Array([0xff, 0xd8]),
        jfif,
        quantizationTable,
        frameHeader,
        scanHeader,
        entropyData,
        new Uint8Array([0xff, 0xd9]),
      ]),
    );
    expect(kinds(result.removed)).toEqual([
      "exif",
      "location",
      "xmp",
      "colorProfile",
      "iptc",
      "comment",
      "trailer",
    ]);
  });

  it("keeps the ICC profile and writes back only the orientation", function () {
    const result = stripMetadata(createJpeg(6), "jpeg", keepAll);
    expect(result.orientation).toBe(6);
    expect(kinds(result.kept)).toEqual(["colorProfile", "exif"]);
    const exifStart = 2 + jfif.length;
    expect(Array.from(result.bytes.subarray(exifStart, exifStart + 2))).toEqual([0xff, 0xe1]);
    const summary = readTiffSummary(result.bytes.subarray(exifStart + 10, exifStart + 36));
    expect(summary).toEqual({ hasLocation: false, orientation: 6 });
    const text = new TextDecoder().decode(result.bytes);
    expect(text).toContain("ICC_PROFILE");
    expect(text).not.toContain("IPTC");
    expect(text).not.toContain("Shot by me");
  });
});

function createPng(orientation: number) {
  return joinBytes([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    createPngChunk("IHDR", new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
    createPngChunk("iCCP", ascii("sRGB\0\0data")),
    createPngChunk("tEXt", ascii("Author\0Me")),
    createPngChunk("eXIf", createTiff({ orientation, withGps: true })),
    createPngChunk("IDAT", new Uint8Array([1, 2, 3])),
    createPngChunk("tIME", new Uint8Array([7, 230, 1, 1, 0, 0, 0])),
    createPngChunk("IEND", new Uint8Array()),
  ]);
}

function listPngChunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const types: string[] = [];
  let offset = 8;
  while (offset < bytes.length) {
    const length = view.getUint32(offset);
    types.push(new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8)));
    expect(view.getUint32(offset + 8 + length)).toBe(crc32(bytes, offset + 4, offset + 8 + length));
    offset += 12 + length;
  }
  return types;
}

describe("stripping PNG metadata", function () {
  it("drops text, EXIF, and time chunks", function () {
    const result = stripMetadata(createPng(1), "png", keepNothing);
    expect(listPngChunks(result.bytes)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(kinds(result.removed)).toEqual([
      "colorProfile",
      "text",
      "exif",
      "location",
      "timestamp",
    ]);
  });

  it("keeps the profile and a valid orientation-only eXIf chunk", function () {
    const result = stripMetadata(createPng(8), "png", keepAll);
    expect(listPngChunks(result.bytes)).toEqual(["IHDR", "iCCP", "eXIf", "IDAT", "IEND"]);
  });
});

function webpChunk(fourcc: string, data: Uint8Array) {
  const padded = new Uint8Array(8 + data.length + (data.length % 2));
  padded.set(ascii(fourcc));
  new DataView(padded.buffer).setUint32(4, data.length, true);
  padded.set(data, 8);
  return padded;
}

function createWebp(orientation: number) {
  const body = joinBytes([
    ascii("WEBP"),
    webpChunk("VP8X", new Uint8Array([0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
    webpChunk("ICCP", ascii("profile")),
    webpChunk("VP8L", new Uint8Array([0x2f, 0, 0, 0, 0])),
    webpChunk("EXIF", joinBytes([ascii("Exif\0\0"), createTiff({ orientation, withGps: false })])),
    webpChunk("XMP ", ascii("<x:xmpmeta/>")),
  ]);
  const header = new Uint8Array(8);
  header.set(ascii("RIFF"));
  new DataView(header.buffer).setUint32(4, body.length, true);
  return joinBytes([header, body]);
}

function listWebpChunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(4, true)).toBe(bytes.length - 8);
  const fourccs: string[] = [];
  let offset = 12;
  while (offset < bytes.length) {
    const size = view.getUint32(offset + 4, true);
    fourccs.push(new TextDecoder().decode(bytes.subarray(offset, offset + 4)));
    offset += 8 + size + (size % 2);
  }
  return fourccs;
}

describe("stripping WebP metadata", function () {
  it("removes EXIF, XMP, and the profile and clears their flags", function () {
    const result = stripMetadata(createWebp(1), "webp", keepNothing);
    expect(listWebpChunks(result.bytes)).toEqual(["VP8X", "VP8L"]);
    expect(result.bytes[20]).toBe(0);
    expect(kinds(result.removed)).toEqual(["colorProfile", "exif", "xmp"]);
  });

  it("keeps the profile and the orientation with matching flags", function () {
    const result = stripMetadata(createWebp(3), "webp", keepAll);
    expect(listWebpChunks(result.bytes)).toEqual(["VP8X", "ICCP", "VP8L", "EXIF"]);
    expect(result.bytes[20]).toBe(0x28);
  });
});

describe("cleanImageFile", function () {
  it("reports a photo too large for the browser to rotate instead of a generic failure", async function () {
    decodedSize.width = 20_000;
    decodedSize.height = 20_000;
    const file = new File([createJpeg(6) as Uint8Array<ArrayBuffer>], "huge.jpg");
    await expect(
      cleanImageFile(file, { keepColorProfile: true, keepOrientation: true, rotatePixels: true }),
    ).rejects.toBeInstanceOf(ImageTooLargeToRotateError);
  });

  it("strips without decoding when the pixels need no rotation", async function () {
    decodedSize.width = 20_000;
    decodedSize.height = 20_000;
    const file = new File([createJpeg(1) as Uint8Array<ArrayBuffer>], "upright.jpg");
    const result = await cleanImageFile(file, {
      keepColorProfile: true,
      keepOrientation: true,
      rotatePixels: true,
    });
    expect(result.rotated).toBe(false);
  });
});
