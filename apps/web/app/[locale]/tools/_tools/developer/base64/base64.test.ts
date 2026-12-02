import { describe, expect, it } from "vitest";

import { decodeBase64, encodeBase64, parseDataUrl, wrapLines } from "./base64-codec";
import { detectFileType, getExtensionForMimeType, readAsText } from "./detect-file-type";
import { encodeFileBase64 } from "./encode-file-base64";

const encoder = new TextEncoder();
const standard = { padding: true, urlSafe: false };

function decodedBytes(text: string) {
  const result = decodeBase64(text);
  if (!result.ok) throw new Error(result.reason);
  return Array.from(result.bytes);
}

describe("Base64", function () {
  it("encodes the RFC 4648 test vectors", function () {
    const vectors = ["", "Zg==", "Zm8=", "Zm9v", "Zm9vYg==", "Zm9vYmE=", "Zm9vYmFy"];
    for (const [length, expected] of vectors.entries()) {
      expect(encodeBase64(encoder.encode("foobar".slice(0, length)), standard)).toBe(expected);
    }
  });

  it("writes URL-safe Base64 without padding and wraps MIME lines", function () {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xbf, 0xfe]);
    expect(encodeBase64(bytes, standard)).toBe("+/+//g==");
    expect(encodeBase64(bytes, { padding: false, urlSafe: true })).toBe("-_-__g");
    expect(
      wrapLines("a".repeat(160), 76)
        .split("\n")
        .map((line) => line.length),
    ).toEqual([76, 76, 8]);
  });

  it("decodes standard and URL-safe text, ignoring whitespace and missing padding", function () {
    expect(decodedBytes("Zm9v\nYmE")).toEqual(Array.from(encoder.encode("fooba")));
    expect(decodedBytes("-_-__g")).toEqual([0xfb, 0xff, 0xbf, 0xfe]);
    expect(decodeBase64("Zm9v!")).toEqual({
      ok: false,
      reason: "invalid-character",
      character: "!",
      position: 5,
    });
    expect(decodeBase64("Zm9vY")).toEqual({ ok: false, reason: "invalid-length" });
  });

  it("round-trips random bytes", function () {
    const bytes = new Uint8Array(1_000);
    crypto.getRandomValues(bytes);
    expect(decodedBytes(encodeBase64(bytes, standard))).toEqual(Array.from(bytes));
  });

  it("encodes files in slices that join into the same Base64", async function () {
    const bytes = new Uint8Array(3 * 1024 * 1024 + 5);
    crypto.getRandomValues(bytes.subarray(0, 65_536));
    const progress: number[] = [];
    const encoded = await encodeFileBase64(
      new Blob([bytes]),
      standard,
      function recordProgress(fraction) {
        progress.push(fraction);
      },
      new AbortController().signal,
    );
    expect(encoded).toBe(encodeBase64(bytes, standard));
    expect(progress.at(-1)).toBe(1);
  });

  it("parses data URLs", function () {
    expect(parseDataUrl("data:image/png;base64,iVBORw0")).toEqual({
      mimeType: "image/png",
      base64: "iVBORw0",
    });
    expect(parseDataUrl("data:;charset=utf-8;base64,QQ==")).toEqual({
      mimeType: "application/octet-stream",
      base64: "QQ==",
    });
    expect(parseDataUrl("iVBORw0")).toBeNull();
  });

  it("detects file types from magic bytes and content", function () {
    expect(detectFileType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toEqual({
      mimeType: "image/png",
      extension: "png",
    });
    expect(detectFileType(encoder.encode("RIFF\0\0\0\0WEBPVP8")).mimeType).toBe("image/webp");
    expect(detectFileType(encoder.encode("%PDF-1.7")).extension).toBe("pdf");
    expect(
      detectFileType(encoder.encode('<svg xmlns="http://www.w3.org/2000/svg"/>')).mimeType,
    ).toBe("image/svg+xml");
    expect(detectFileType(encoder.encode("hello")).mimeType).toBe("text/plain");
    expect(detectFileType(Uint8Array.from([0, 1, 2, 3, 250])).extension).toBe("bin");
    expect(readAsText(Uint8Array.from([0xff]))).toBeNull();
    expect(getExtensionForMimeType("image/svg+xml")).toBe("svg");
    expect(getExtensionForMimeType("application/x-tar")).toBe("tar");
  });
});
