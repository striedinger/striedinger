import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { detectFileType, findTypeMismatch } from "./detect-file-type";

function bytes(...values: number[]) {
  return new Uint8Array(values);
}

function text(value: string) {
  return new TextEncoder().encode(value);
}

function withAscii(length: number, offset: number, value: string) {
  const head = new Uint8Array(length);
  head.set(text(value), offset);
  return head;
}

describe("detectFileType", function () {
  it("recognizes common formats by their magic bytes", function () {
    expect(detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.id).toBe(
      "png",
    );
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0))?.id).toBe("jpeg");
    expect(detectFileType(text("%PDF-1.7\n"))?.mime).toBe("application/pdf");
    expect(detectFileType(text("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))?.id).toBe("webp");
    expect(detectFileType(text("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))?.id).toBe("wav");
    expect(detectFileType(bytes(0x7f, 0x45, 0x4c, 0x46, 2))?.category).toBe("executable");
  });

  it("reads ISO base media brands to tell MP4, HEIC, and AVIF apart", function () {
    expect(detectFileType(text("\u0000\u0000\u0000\u0018ftypmp42"))?.id).toBe("mp4");
    expect(detectFileType(text("\u0000\u0000\u0000\u0018ftypheic"))?.id).toBe("heic");
    expect(detectFileType(text("\u0000\u0000\u0000\u001cftypavif"))?.id).toBe("avif");
    expect(detectFileType(text("\u0000\u0000\u0000\u0014ftypqt  "))?.id).toBe("mov");
  });

  it("finds signatures that sit past the start of the file", function () {
    expect(detectFileType(withAscii(1024, 257, "ustar"))?.id).toBe("tar");
    expect(detectFileType(withAscii(40_000, 32_769, "CD001"))?.id).toBe("iso");
  });

  it("looks inside ZIP containers for Office documents and other packages", function () {
    const docx = zipSync({
      "[Content_Types].xml": text("<Types/>"),
      "word/document.xml": text("<w/>"),
    });
    expect(detectFileType(docx)?.id).toBe("docx");
    const jar = zipSync({ "META-INF/MANIFEST.MF": text("Manifest-Version: 1.0") });
    expect(detectFileType(jar)?.id).toBe("jar");
    expect(detectFileType(zipSync({ "a.txt": text("a") }))?.id).toBe("zip");
  });

  it("sniffs text formats and rejects unknown binary data", function () {
    expect(detectFileType(text('<?xml version="1.0"?><svg xmlns="x"/>'))?.id).toBe("svg");
    expect(detectFileType(text("<!DOCTYPE html><html></html>"))?.id).toBe("html");
    expect(detectFileType(text('{"name": "value"}'))?.id).toBe("json");
    expect(detectFileType(text("Hello, wörld"))?.id).toBe("text");
    expect(detectFileType(bytes(0x01, 0x02, 0x00, 0x9f, 0x13))).toBeNull();
  });
});

describe("findTypeMismatch", function () {
  it("warns when the extension hides another format", function () {
    const png = detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a));
    expect(findTypeMismatch("invoice.pdf", "application/pdf", png)).toEqual({
      extension: true,
      mime: true,
    });
    expect(findTypeMismatch("photo.PNG", "image/png", png)).toEqual({
      extension: false,
      mime: false,
    });
  });

  it("accepts container formats under their own extensions", function () {
    const zip = detectFileType(zipSync({ "a.txt": text("a") }));
    expect(findTypeMismatch("book.cbz", "", zip).extension).toBe(false);
    expect(findTypeMismatch("notes.txt", "text/plain", zip).extension).toBe(true);
  });
});
