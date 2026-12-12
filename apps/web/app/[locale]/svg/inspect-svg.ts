import type { SvgInspection } from "./types";

import { hasText } from "../../../lib/values";

export const maximumSvgCharacters = 1_000_000;

const svgNamespace = "http://www.w3.org/2000/svg";

export function inspectSvg(source: string): SvgInspection {
  if (!source.trim()) return { status: "empty" };
  if (source.length > maximumSvgCharacters) {
    return { status: "invalid", error: "", reason: "too-large" };
  }
  const document = new DOMParser().parseFromString(source, "image/svg+xml");
  const parserError = document.querySelector("parsererror");
  if (parserError) {
    return { status: "invalid", error: readParserError(parserError), reason: "syntax" };
  }
  const root = document.documentElement;
  if (root.localName !== "svg" || root.namespaceURI !== svgNamespace) {
    return { status: "invalid", error: "", reason: "not-svg" };
  }
  const viewBox = readViewBox(root.getAttribute("viewBox"));
  return {
    status: "valid",
    byteLength: new TextEncoder().encode(source).byteLength,
    elementCount: root.querySelectorAll("*").length + 1,
    height: readLength(root.getAttribute("height")) ?? viewBox?.height ?? null,
    width: readLength(root.getAttribute("width")) ?? viewBox?.width ?? null,
  };
}

function readParserError<ParserErrorType extends Element>(parserError: Readonly<ParserErrorType>) {
  const lines = parserError.textContent
    .split("\n")
    .map(function trimLine(line) {
      return line.trim();
    })
    .filter(Boolean);
  const message =
    lines.find(function isDetail(line) {
      return /line \d+/iu.test(line);
    }) ??
    lines[0] ??
    "";
  return message.replace(/^This page contains the following errors:\s*/iu, "").slice(0, 200);
}

function readLength(value: string | null) {
  if (!hasText(value)) return null;
  const match = /^\s*(\d*\.?\d+)\s*(px)?\s*$/u.exec(value);
  const length = match ? Number(match[1]) : Number.NaN;
  return length > 0 ? length : null;
}

function readViewBox(value: string | null) {
  const numbers = value
    ?.trim()
    .split(/[\s,]+/u)
    .map(Number);
  if (
    numbers?.length !== 4 ||
    numbers.some(function someIsNaN(entryValue) {
      return Number.isNaN(entryValue);
    })
  )
    return null;
  const [, , width = 0, height = 0] = numbers;
  return width > 0 && height > 0 ? { width, height } : null;
}
