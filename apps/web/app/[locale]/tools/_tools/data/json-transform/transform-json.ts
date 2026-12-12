import type { JsonValue } from "../../../../json/types";
import type { FlattenPathStyle } from "../shared/flatten-json";
import type { JsonSyntaxError } from "../shared/parse-json-document";

import { hasText } from "../../../../../../lib/values";
import { isJsonArray } from "../../../../json/types";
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

interface JsonTransformOptions {
  readonly delimiter: string;
  readonly indent: JsonIndent;
  readonly naturalSort: boolean;
  readonly operation: JsonOperation;
  readonly pathStyle: FlattenPathStyle;
}

export interface JsonTransformRequest extends JsonTransformOptions {
  readonly input: string;
}

export type JsonTransformError =
  | { readonly kind: "conflict"; readonly key: string }
  | { readonly kind: "not-flat" }
  | { readonly kind: "not-string" }
  | { readonly kind: "syntax"; readonly error: JsonSyntaxError };

export type JsonTransformResult =
  | { readonly status: "empty" }
  | { readonly status: "invalid"; readonly error: JsonTransformError }
  | {
      readonly status: "valid";
      readonly inputBytes: number;
      readonly output: string;
      readonly outputBytes: number;
    };

const textEncoder = new TextEncoder();

function getIndent(indent: JsonIndent) {
  return indent === "tab" ? "\t" : Number(indent);
}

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
      if (typeof value !== "object" || value === null || isJsonArray(value)) {
        return { status: "invalid", error: { kind: "not-flat" } };
      }
      const unflattened = unflattenJson(value, request.pathStyle, request.delimiter);
      return "conflict" in unflattened
        ? { status: "invalid", error: { kind: "conflict", key: unflattened.conflict } }
        : complete(input, JSON.stringify(unflattened.value, null, indent));
    }
    default:
      throw new RangeError("Unexpected operation");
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

function unescapeJsonString(input: string): string | undefined {
  const trimmed = input.trim();
  const literal =
    trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
      ? trimmed
      : `"${trimmed.replaceAll(/(?<!\\)((?:\\\\)*)"/gu, '$1\\"')}"`;
  try {
    const value: unknown = JSON.parse(literal);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

function sortJsonKeys(value: JsonValue, natural: boolean): JsonValue {
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "variant" });
  function compareKeys(left: string, right: string) {
    if (natural) return collator.compare(left, right);
    return left < right ? -1 : left > right ? 1 : 0;
  }
  function sortValue(current: JsonValue): JsonValue {
    if (isJsonArray(current))
      return current.map(function mapSortValue(entryValue) {
        return sortValue(entryValue);
      });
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
  readonly isIndex: boolean;
  readonly key: string;
}

function splitFlatKey(key: string, pathStyle: FlattenPathStyle, delimiter: string) {
  const segments: PathSegment[] = [];
  for (const part of delimiter ? key.split(delimiter) : [key]) {
    if (pathStyle === "dot") {
      segments.push({ key: part, isIndex: isArrayIndex(part) });
      continue;
    }
    const match = /^([^[]*)((?:\[\d+\])*)$/u.exec(part);
    if (!match) {
      segments.push({ key: part, isIndex: false });
      continue;
    }
    if (hasText(match[1])) segments.push({ key: match[1], isIndex: false });
    for (const index of (match[2] ?? "").matchAll(/\[(\d+)\]/gu)) {
      segments.push({ key: index[1] ?? "0", isIndex: true });
    }
  }
  return segments;
}

type JsonContainer = readonly JsonValue[] | { readonly [key: string]: JsonValue };

function unflattenJson(
  flat: Readonly<Record<string, JsonValue>>,
  pathStyle: FlattenPathStyle,
  delimiter: string,
): { readonly value: JsonValue } | { readonly conflict: string } {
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
      const target = container;
      if (isJsonArray(target) && !isArrayIndex(segment.key)) return { conflict: key };
      const isLast = position === segments.length - 1;
      const existing = readChild(target, segment.key);
      if (isLast) {
        if (existing !== undefined) return { conflict: key };
        writeChild(target, segment.key, leaf);
        break;
      }
      if (existing === undefined) {
        const nextSegment = segments[position + 1];
        const created: JsonValue = (nextSegment?.isIndex ?? false) ? [] : {};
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
  return /^(?:0|[1-9]\d*)$/u.test(key) && Number(key) <= maximumArrayIndex;
}

function readChild(container: JsonContainer, key: string): JsonValue | undefined {
  if (isJsonArray(container)) return container[Number(key)];
  return getOwnProperty(container, key);
}

function writeChild(container: JsonContainer, key: string, value: JsonValue) {
  if (isJsonArray(container))
    Object.defineProperty(container, key, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  else setOwnProperty(container, key, value);
}

function fillArrayHoles(value: JsonValue): JsonValue {
  if (isJsonArray(value)) {
    return Array.from(value, function fillHole(item: JsonValue | undefined) {
      return fillArrayHoles(item ?? null);
    });
  }
  if (value === null || typeof value !== "object") return value;
  for (const [key, child] of Object.entries(value))
    setOwnProperty(value, key, fillArrayHoles(child));
  return value;
}
