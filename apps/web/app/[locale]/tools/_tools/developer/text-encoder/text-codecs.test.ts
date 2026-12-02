import { describe, expect, it } from "vitest";

import type { CodecResult } from "./codec-result";

import { decodeBase32, encodeBase32 } from "./base32";
import { decodeBytes, encodeBytes } from "./byte-codecs";
import { decodeHtmlEntities, encodeHtmlEntities } from "./html-entities";
import { decodeMorse, encodeMorse, scheduleMorseTones } from "./morse-code";
import { decodeQuotedPrintable, encodeQuotedPrintable } from "./quoted-printable";
import { rot13, rot47 } from "./rot-ciphers";
import { defaultTextCodecOptions, runTextCodec, textSchemes } from "./text-schemes";
import { escapeUnicode, fromCodePoints, toCodePoints, unescapeUnicode } from "./unicode-escapes";
import { decodeUrl, encodeUrl } from "./url-codec";

const sample = "Héllo, wörld! 1 < 2 & “quotes” 😀 日本";

function readValue(result: CodecResult) {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const reversibleSchemes = textSchemes.filter(function isReversible(scheme) {
  return scheme !== "morse";
});

describe("text codecs", function () {
  it.each(reversibleSchemes)("round-trips %s with the default options", function (scheme) {
    const encoded = readValue(runTextCodec(sample, scheme, "encode", defaultTextCodecOptions));
    expect(runTextCodec(encoded, scheme, "decode", defaultTextCodecOptions)).toEqual({
      ok: true,
      value: sample,
    });
  });

  it("percent-encodes URL components, whole URIs, and form values", function () {
    expect(encodeUrl("a b&c/é", "component")).toEqual({ ok: true, value: "a%20b%26c%2F%C3%A9" });
    expect(encodeUrl("https://x.dev/a b?q=1", "uri")).toEqual({
      ok: true,
      value: "https://x.dev/a%20b?q=1",
    });
    expect(encodeUrl("a b!", "form")).toEqual({ ok: true, value: "a+b%21" });
    expect(decodeUrl("a+b%21", "form")).toEqual({ ok: true, value: "a b!" });
    expect(decodeUrl("%E0%A4%A", "component")).toEqual({ ok: false, error: "invalid-percent" });
  });

  it("escapes HTML minimally or every non-ASCII character", function () {
    expect(encodeHtmlEntities(`<a href="x">©</a>`, "named", false)).toBe(
      "&lt;a href=&quot;x&quot;&gt;©&lt;/a&gt;",
    );
    expect(encodeHtmlEntities("© 😀", "named", true)).toBe("&copy; &#x1F600;");
    expect(encodeHtmlEntities("é", "decimal", true)).toBe("&#233;");
    expect(decodeHtmlEntities("&eacute;&#x1F600;&#38;&unknown;")).toEqual({
      ok: true,
      value: "é😀&&unknown;",
    });
  });

  it("writes and reads bytes in hex, binary, decimal, and octal", function () {
    const options = { prefix: "none", separator: "space", uppercase: false } as const;
    expect(encodeBytes("Hé", "hex", options)).toBe("48 c3 a9");
    expect(encodeBytes("Hi", "hex", { ...options, prefix: "0x", separator: "comma" })).toBe(
      "0x48, 0x69",
    );
    expect(encodeBytes("Hi", "binary", options)).toBe("01001000 01101001");
    expect(encodeBytes("Hi", "decimal", options)).toBe("72 105");
    expect(encodeBytes("Hi", "octal", options)).toBe("110 151");
    expect(decodeBytes("0x48:0x69", "hex")).toEqual({ ok: true, value: "Hi" });
    expect(decodeBytes("4869", "hex")).toEqual({ ok: true, value: "Hi" });
    expect(decodeBytes("0100100001101001", "binary")).toEqual({ ok: true, value: "Hi" });
    expect(decodeBytes("486", "hex")).toMatchObject({ ok: false, error: "invalid-hex" });
    expect(decodeBytes("256", "decimal")).toMatchObject({ ok: false, error: "invalid-decimal" });
    expect(decodeBytes("ff fe", "hex")).toEqual({ ok: false, error: "invalid-utf8" });
  });

  it("escapes Unicode in several syntaxes and reads them back", function () {
    expect(escapeUnicode("é😀", "js", false)).toBe("\\u00E9\\uD83D\\uDE00");
    expect(escapeUnicode("é😀", "es6", false)).toBe("\\u{E9}\\u{1F600}");
    expect(escapeUnicode("é", "hex", false)).toBe("\\xE9");
    expect(escapeUnicode("é", "css", false)).toBe("\\E9 ");
    expect(escapeUnicode("A", "html", true)).toBe("&#x41;");
    expect(escapeUnicode("😀", "python", false)).toBe("\\U0001F600");
    expect(unescapeUnicode("\\uD83D\\uDE00 \\u{E9}\\x41\\n&#65;")).toEqual({
      ok: true,
      value: "😀 éA\n&#65;".replace("&#65;", "A"),
    });
    expect(unescapeUnicode("\\q")).toMatchObject({ ok: false, error: "invalid-escape" });
    expect(toCodePoints("A😀")).toBe("U+0041 U+1F600");
    expect(fromCodePoints("U+0041, 0x1F600 e9")).toEqual({ ok: true, value: "A😀é" });
    expect(fromCodePoints("U+110000")).toMatchObject({ ok: false });
  });

  it("encodes Base32 with RFC 4648 test vectors and Crockford's alphabet", function () {
    expect(encodeBase32("foobar", "rfc4648", true)).toBe("MZXW6YTBOI======");
    expect(encodeBase32("foobar", "rfc4648", false)).toBe("MZXW6YTBOI");
    expect(encodeBase32("foobar", "hex", true)).toBe("CPNMUOJ1E8======");
    expect(encodeBase32("foobar", "crockford", true)).toBe("CSQPYRK1E8");
    expect(decodeBase32("mzxw6ytboi", "rfc4648")).toEqual({ ok: true, value: "foobar" });
    expect(decodeBase32("CSQP-YRK1-E8", "crockford")).toEqual({ ok: true, value: "foobar" });
    expect(decodeBase32("MZ1", "rfc4648")).toEqual({
      ok: false,
      error: "invalid-base32",
      detail: "1",
    });
  });

  it("rotates letters and printable ASCII", function () {
    expect(rot13("Hello, World!")).toBe("Uryyb, Jbeyq!");
    expect(rot47("Hello, World!")).toBe("w6==@[ (@C=5P");
    expect(rot47(rot47("a~!"))).toBe("a~!");
  });

  it("writes and reads international Morse code", function () {
    expect(encodeMorse("SOS Help")).toEqual({ ok: true, value: "... --- ... / .... . .-.. .--." });
    expect(encodeMorse("Café")).toEqual({ ok: true, value: "-.-. .- ..-. ." });
    expect(encodeMorse("a#")).toEqual({ ok: false, error: "unsupported-morse", detail: "#" });
    expect(decodeMorse("... --- ... / •••• ·")).toEqual({ ok: true, value: "SOS HE" });
    expect(decodeMorse("........")).toMatchObject({ ok: false, error: "unknown-morse" });
  });

  it("times Morse tones with the PARIS standard", function () {
    const { tones, duration } = scheduleMorseTones(". / -", 12);
    expect(tones).toHaveLength(2);
    expect(tones[1]?.start).toBeCloseTo(0.1 * 8);
    expect(tones[1]?.duration).toBeCloseTo(0.3);
    expect(duration).toBeCloseTo(0.1 * 12);
  });

  it("encodes quoted-printable with soft line breaks", function () {
    expect(encodeQuotedPrintable("café = ok")).toBe("caf=C3=A9 =3D ok");
    const long = "a".repeat(100);
    const encoded = encodeQuotedPrintable(long);
    expect(encoded.split("\r\n").every((line) => line.length <= 76)).toBe(true);
    expect(decodeQuotedPrintable(encoded)).toEqual({ ok: true, value: long });
    expect(decodeQuotedPrintable("=ZZ")).toMatchObject({ ok: false });
  });
});
