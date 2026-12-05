import type { JsonValue } from "../../../../json/types";
import type { FlattenPathStyle } from "../shared/flatten-json";
import type { JsonSyntaxError } from "../shared/parse-json-document";

import { flattenJson } from "../shared/flatten-json";
import { getOwnProperty, setOwnProperty } from "../shared/own-property";
import { parseJsonDocument } from "../shared/parse-json-document";

export const jsonOperations = [
  "format",
  "minify",
  "sort",
  "flatten",
  "unflatten",
  "escape",
  "unescape",
] as const;

export type JsonOperation = (typeof jsonOperations)[number];

export type JsonIndent = "2" | "4" | "tab";

export interface JsonTransformOptions {
  delimiter: string;
  indent: JsonIndent;
  naturalSort: boolean;
  operation: JsonOperation;
  pathStyle: FlattenPathStyle;
}

export interface JsonTransformRequest extends JsonTransformOptions {
  input: string;
}

export type JsonTransformError =
  | { kind: "conflict"; key: string }
  | { kind: "not-flat" }
  | { kind: "not-string" }
  | { kind: "syntax"; error: JsonSyntaxError };

export type JsonTransformResult =
  | { status: "empty" }
  | { status: "invalid"; error: JsonTransformError }
  | { status: "valid"; inputBytes: number; output: string; outputBytes: number };

const textEncoder = new TextEncoder();

function getIndent(indent: JsonIndent) {
  return indent === "tab" ? "\t" : Number(indent);
}

/** Applies one JSON transformation to the input text. */
export function transformJson(request: JsonTransformRequest): JsonTransformResult {
  const { input, operation } = request;
  if (!input.trim()) return { status: "empty" };
  const indent = getIndent(request.indent);

  if (operation === "escape") return complete(input, JSON.stringify(input));
  if (operation === "unescape") {
    const decoded = unescapeJsonString(input);
    return decoded === undefined
      ? { status: "invalid", error: { kind: "not-string" } }
      : complete(input, decoded);
  }

  const document = parseJsonDocument(input);
  if (document.status === "empty") return { status: "empty" };
  if (document.status === "invalid") {
    return { status: "invalid", error: { kind: "syntax", error: document.error } };
  }
  const { value } = document;

  switch (operation) {
    case "format":
      return complete(input, JSON.stringify(value, null, indent));
    case "minify":
      return complete(input, JSON.stringify(value));
    case "sort":
      return complete(
        input,
        JSON.stringify(sortJsonKeys(value, request.naturalSort), null, indent),
      );
    case "flatten":
      return complete(
        input,
        JSON.stringify(flattenJson(value, request.pathStyle, request.delimiter), null, indent),
      );
    case "unflatten": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return { status: "invalid", error: { kind: "not-flat" } };
      }
      const unflattened = unflattenJson(value, request.pathStyle, request.delimiter);
      return "conflict" in unflattened
        ? { status: "invalid", error: { kind: "conflict", key: unflattened.conflict } }
        : complete(input, JSON.stringify(unflattened.value, null, indent));
    }
  }
}

function complete(input: string, output: string): JsonTransformResult {
  return {
    status: "valid",
    output,
    inputBytes: textEncoder.encode(input).length,
    outputBytes: textEncoder.encode(output).length,
  };
}

/** Decodes a JSON string literal, with or without its surrounding quotes. */
export function unescapeJsonString(input: string): string | undefined {
  const trimmed = input.trim();
  const literal =
    trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed
      : `"${trimmed.replaceAll(/(?<!\\)((?:\\\\)*)"/g, '$1\\"')}"`;
  try {
    const value: unknown = JSON.parse(literal);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Sorts object keys at every depth, in code point or natural (numbers by value) order. */
export function sortJsonKeys(value: JsonValue, natural: boolean): JsonValue {
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "variant" });
  function compareKeys(left: string, right: string) {
    if (natural) return collator.compare(left, right);
    return left < right ? -1 : left > right ? 1 : 0;
  }
  function sortValue(current: JsonValue): JsonValue {
    if (Array.isArray(current)) return current.map(sortValue);
    if (current === null || typeof current !== "object") return current;
    const sorted: Record<string, JsonValue> = {};
    for (const key of Object.keys(current).toSorted(compareKeys)) {
      const child = current[key];
      if (child !== undefined) setOwnProperty(sorted, key, sortValue(child));
    }
    return sorted;
  }
  return sortValue(value);
}

interface PathSegment {
  isIndex: boolean;
  key: string;
}

function splitFlatKey(key: string, pathStyle: FlattenPathStyle, delimiter: string) {
  const segments: PathSegment[] = [];
  for (const part of delimiter ? key.split(delimiter) : [key]) {
    if (pathStyle === "dot") {
      segments.push({ key: part, isIndex: isArrayIndex(part) });
      continue;
    }
    const match = /^([^[]*)((?:\[\d+\])*)$/.exec(part);
    if (!match) {
      segments.push({ key: part, isIndex: false });
      continue;
    }
    if (match[1]) segments.push({ key: match[1], isIndex: false });
    for (const index of (match[2] ?? "").matchAll(/\[(\d+)\]/g)) {
      segments.push({ key: index[1] ?? "0", isIndex: true });
    }
  }
  return segments;
}

type MutableContainer = JsonValue[] | Record<string, JsonValue>;

/** Rebuilds nested objects and arrays from keys written by {@link flattenJson}. */
export function unflattenJson(
  flat: Readonly<Record<string, JsonValue>>,
  pathStyle: FlattenPathStyle,
  delimiter: string,
): { value: JsonValue } | { conflict: string } {
  let root: JsonValue | undefined;
  for (const [key, leaf] of Object.entries(flat)) {
    const segments = key === "" ? [] : splitFlatKey(key, pathStyle, delimiter);
    if (segments.length === 0) {
      if (root !== undefined) return { conflict: key };
      root = leaf;
      continue;
    }
    const first = segments[0];
    if (!first) continue;
    root ??= first.isIndex ? [] : {};
    let container: JsonValue = root;
    for (const [position, segment] of segments.entries()) {
      if (container === null || typeof container !== "object") return { conflict: key };
      const target = container as MutableContainer;
      if (Array.isArray(target) && !isArrayIndex(segment.key)) return { conflict: key };
      const isLast = position === segments.length - 1;
      const existing = readChild(target, segment.key);
      if (isLast) {
        if (existing !== undefined) return { conflict: key };
        writeChild(target, segment.key, leaf);
        break;
      }
      if (existing === undefined) {
        const nextSegment = segments[position + 1];
        const created: JsonValue = nextSegment?.isIndex ? [] : {};
        writeChild(target, segment.key, created);
        container = created;
      } else {
        container = existing;
      }
    }
  }
  return { value: fillArrayHoles(root ?? {}) };
}

const maximumArrayIndex = 100_000;

function isArrayIndex(key: string) {
  return /^(?:0|[1-9]\d*)$/.test(key) && Number(key) <= maximumArrayIndex;
}

function readChild(container: MutableContainer, key: string): JsonValue | undefined {
  if (Array.isArray(container)) return container[Number(key)];
  return getOwnProperty(container, key);
}

function writeChild(container: MutableContainer, key: string, value: JsonValue) {
  if (Array.isArray(container)) container[Number(key)] = value;
  else setOwnProperty(container, key, value);
}

function fillArrayHoles(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return Array.from(value, function fillHole(item) {
      return (item as JsonValue | undefined) === undefined ? null : fillArrayHoles(item);
    });
  }
  if (value === null || typeof value !== "object") return value;
  for (const [key, child] of Object.entries(value))
    setOwnProperty(value, key, fillArrayHoles(child));
  return value;
}
