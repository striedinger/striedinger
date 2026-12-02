import type { FileCategory } from "../shared/file-categories";

import { getExtension } from "../shared/file-categories";
import { fileFormats } from "./file-signatures";

/** What a file's bytes say it is. */
export interface DetectedType {
  category: FileCategory;
  extensions: readonly string[];
  id: string;
  mime: string;
  name: string;
}

/** How many bytes from the start of a file detection needs, enough for ISO images. */
export const detectionHeadLength = 65_536;

function derived(
  id: string,
  name: string,
  mime: string,
  category: FileCategory,
  extensions: string,
): DetectedType {
  return { id, name, mime, category, extensions: extensions.split(" ") };
}

const zipFamily = {
  docx: derived(
    "docx",
    "Word document",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "document",
    "docx docm dotx",
  ),
  xlsx: derived(
    "xlsx",
    "Excel workbook",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "document",
    "xlsx xlsm xltx",
  ),
  pptx: derived(
    "pptx",
    "PowerPoint presentation",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "document",
    "pptx pptm potx",
  ),
  epub: derived("epub", "EPUB", "application/epub+zip", "document", "epub"),
  odt: derived(
    "odt",
    "OpenDocument text",
    "application/vnd.oasis.opendocument.text",
    "document",
    "odt",
  ),
  ods: derived(
    "ods",
    "OpenDocument spreadsheet",
    "application/vnd.oasis.opendocument.spreadsheet",
    "document",
    "ods",
  ),
  odp: derived(
    "odp",
    "OpenDocument presentation",
    "application/vnd.oasis.opendocument.presentation",
    "document",
    "odp",
  ),
  apk: derived(
    "apk",
    "Android package",
    "application/vnd.android.package-archive",
    "archive",
    "apk aab",
  ),
  ipa: derived("ipa", "iOS app", "application/octet-stream", "archive", "ipa"),
  jar: derived("jar", "Java archive", "application/java-archive", "archive", "jar war ear"),
  vsix: derived("vsix", "VSIX extension", "application/vsix", "archive", "vsix"),
} as const;

const zipLikeExtensions = new Set([
  "zip",
  "docx",
  "docm",
  "dotx",
  "xlsx",
  "xlsm",
  "xltx",
  "pptx",
  "pptm",
  "potx",
  "epub",
  "odt",
  "ods",
  "odp",
  "odg",
  "apk",
  "aab",
  "ipa",
  "jar",
  "war",
  "ear",
  "vsix",
  "xpi",
  "crx",
  "kmz",
  "sketch",
  "pages",
  "numbers",
  "key",
  "cbz",
  "3mf",
  "nupkg",
  "whl",
  "usdz",
  "xps",
  "oxps",
]);

const textFormats = {
  svg: derived("svg", "SVG", "image/svg+xml", "image", "svg"),
  html: derived("html", "HTML", "text/html", "code", "html htm xhtml"),
  xml: derived("xml", "XML", "application/xml", "data", "xml plist xsd xsl rss atom gpx kml"),
  json: derived("json", "JSON", "application/json", "data", "json geojson webmanifest map"),
  text: derived("text", "Plain text", "text/plain", "text", "txt"),
  utf16: derived("utf16", "Plain text (UTF-16)", "text/plain", "text", "txt"),
} as const;

const otherDerived = {
  webm: derived("webm", "WebM", "video/webm", "video", "webm"),
  opus: derived("opus", "Ogg Opus", "audio/ogg", "audio", "opus ogg oga"),
  vorbis: derived("vorbis", "Ogg Vorbis", "audio/ogg", "audio", "ogg oga"),
  theora: derived("theora", "Ogg Theora", "video/ogg", "video", "ogv ogg"),
  javaClass: derived("class", "Java class", "application/java-vm", "executable", "class"),
  mpegTs: derived("mpegts", "MPEG transport stream", "video/mp2t", "video", "ts mts m2ts"),
} as const;

/** Identifies a file from its first bytes, or returns `null` for unrecognized binary data. */
export function detectFileType(head: Uint8Array): DetectedType | null {
  if (isMpegTransportStream(head)) return otherDerived.mpegTs;
  const matched = fileFormats.find(function matchesFormat(candidate) {
    return candidate.signatures.some(function matchesSignature(signature) {
      return matchesBytes(head, signature.offset, signature.bytes);
    });
  });
  if (matched) return refine(matched, head);
  return detectText(head);
}

function refine(matched: DetectedType, head: Uint8Array): DetectedType {
  switch (matched.id) {
    case "zip":
      return refineZip(head) ?? matched;
    case "ogg":
      if (matchesText(head, 28, "OpusHead")) return otherDerived.opus;
      if (matchesText(head, 29, "vorbis")) return otherDerived.vorbis;
      if (matchesText(head, 29, "theora")) return otherDerived.theora;
      return matched;
    case "mkv":
      return latin1(head.subarray(0, 64)).includes("webm") ? otherDerived.webm : matched;
    case "fat":
      return readUint32BigEndian(head, 4) >= 30 ? otherDerived.javaClass : matched;
    default:
      return matched;
  }
}

function refineZip(head: Uint8Array): DetectedType | null {
  const names = latin1(head);
  if (names.includes("[Content_Types].xml")) {
    if (names.includes("word/")) return zipFamily.docx;
    if (names.includes("xl/")) return zipFamily.xlsx;
    if (names.includes("ppt/")) return zipFamily.pptx;
  }
  if (names.includes("mimetypeapplication/epub+zip")) return zipFamily.epub;
  if (names.includes("mimetypeapplication/vnd.oasis.opendocument.text")) return zipFamily.odt;
  if (names.includes("mimetypeapplication/vnd.oasis.opendocument.spreadsheet")) {
    return zipFamily.ods;
  }
  if (names.includes("mimetypeapplication/vnd.oasis.opendocument.presentation")) {
    return zipFamily.odp;
  }
  if (names.includes("AndroidManifest.xml")) return zipFamily.apk;
  if (names.includes("extension.vsixmanifest")) return zipFamily.vsix;
  if (/Payload\/[^/]+\.app\//.test(names)) return zipFamily.ipa;
  if (names.includes("META-INF/MANIFEST.MF")) return zipFamily.jar;
  return null;
}

function detectText(head: Uint8Array): DetectedType | null {
  if (head.length === 0) return null;
  if (matchesBytes(head, 0, [0xff, 0xfe]) || matchesBytes(head, 0, [0xfe, 0xff])) {
    return textFormats.utf16;
  }
  if (head.includes(0)) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
  } catch {
    return null;
  }
  if (hasManyControlCharacters(text)) return null;
  const start = text.replace(/^﻿/, "").trimStart();
  const lowerStart = start.slice(0, 512).toLowerCase();
  if (
    lowerStart.startsWith("<svg") ||
    (lowerStart.startsWith("<?xml") && lowerStart.includes("<svg"))
  ) {
    return textFormats.svg;
  }
  if (lowerStart.startsWith("<!doctype html") || lowerStart.startsWith("<html")) {
    return textFormats.html;
  }
  if (lowerStart.startsWith("<?xml")) return textFormats.xml;
  if (/^[[{]\s*["[{\d\-tfn\]}]/.test(start)) return textFormats.json;
  return textFormats.text;
}

function hasManyControlCharacters(text: string) {
  let controls = 0;
  for (const character of text.slice(0, 4096)) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13 && code !== 12) controls += 1;
  }
  return controls > 8;
}

function isMpegTransportStream(head: Uint8Array) {
  return head.length > 376 && head[0] === 0x47 && head[188] === 0x47 && head[376] === 0x47;
}

function matchesBytes(head: Uint8Array, offset: number, bytes: readonly (number | null)[]) {
  if (head.length < offset + bytes.length) return false;
  return bytes.every(function matchesByte(expected, index) {
    return expected === null || head[offset + index] === expected;
  });
}

function matchesText(head: Uint8Array, offset: number, text: string) {
  return matchesBytes(
    head,
    offset,
    Array.from(text, function toByte(character) {
      return character.codePointAt(0) ?? 0;
    }),
  );
}

function readUint32BigEndian(head: Uint8Array, offset: number) {
  if (head.length < offset + 4) return 0;
  return new DataView(head.buffer, head.byteOffset + offset, 4).getUint32(0);
}

function latin1(bytes: Uint8Array) {
  return new TextDecoder("latin1").decode(bytes);
}

export interface TypeMismatch {
  /** The extension does not belong to the detected format. */
  extension: boolean;
  /** The browser's guess from the name is a different kind of media than the content. */
  mime: boolean;
}

/** Compares what the name and the browser claim with what the bytes say. */
export function findTypeMismatch(
  fileName: string,
  browserMime: string,
  detected: DetectedType | null,
): TypeMismatch {
  if (!detected) return { extension: false, mime: false };
  const extension = getExtension(fileName);
  const extensionMatches =
    extension === "" ||
    detected.extensions.includes(extension) ||
    (detected.id === "zip" && zipLikeExtensions.has(extension)) ||
    (detected.category === "text" && isTextualExtension(extension)) ||
    ((detected.id === "json" || detected.id === "xml" || detected.id === "html") &&
      isTextualExtension(extension)) ||
    (detected.id === "ole" && /^(?:doc|xls|ppt|msg|msi|vsd|dot|xlt|pot|pub)$/.test(extension));
  const browserType = browserMime.split("/")[0] ?? "";
  const detectedType = detected.mime.split("/")[0] ?? "";
  const mime =
    browserMime !== "" &&
    browserType !== detectedType &&
    !(browserType === "text" && detected.category === "text") &&
    !(
      browserType === "application" &&
      detectedType !== "image" &&
      detectedType !== "audio" &&
      detectedType !== "video"
    );
  return { extension: !extensionMatches, mime };
}

const textualExtensions = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "tsv",
  "log",
  "json",
  "xml",
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "html",
  "htm",
  "css",
  "js",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "jsx",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "php",
  "sh",
  "sql",
  "srt",
  "vtt",
  "svg",
  "rst",
  "tex",
  "lua",
  "pl",
  "r",
  "dart",
  "vue",
  "svelte",
  "scss",
  "less",
  "gitignore",
  "lock",
  "map",
  "webmanifest",
  "plist",
  "gpx",
  "kml",
  "rss",
  "atom",
  "ics",
  "vcf",
  "geojson",
]);

function isTextualExtension(extension: string) {
  return textualExtensions.has(extension);
}
