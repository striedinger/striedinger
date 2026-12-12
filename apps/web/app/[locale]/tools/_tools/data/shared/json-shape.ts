import type { JsonValue } from "../../../../json/types";
import type { JsonDocumentResult } from "./parse-json-document";

import { ownKeys, hasKey } from "../../../../../../lib/values";
import { parseJsonValue } from "../../../../json/json-value";
import { isJsonArray } from "../../../../json/types";
import { parseJsonDocument } from "./parse-json-document";

export type JsonKind = "array" | "boolean" | "integer" | "null" | "number" | "object" | "string";

export type StringFormat = "date" | "date-time" | "email" | "ipv4" | "uri" | "uuid";

const stringFormatPatterns: Readonly<Record<StringFormat, RegExp>> = {
  "date-time": /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/u,
  date: /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u,
  uri: /^[a-z][\d+.a-z-]*:\/\/\S+$/iu,
  uuid: /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/iu,
  ipv4: /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/u,
};

const stringFormats = ownKeys(stringFormatPatterns);

export function matchesStringFormat(value: string, format: string) {
  if (!hasKey(stringFormatPatterns, format)) return true;
  const pattern = stringFormatPatterns[format];
  if (!pattern.test(value)) return false;
  if (format === "date" || format === "date-time") return !Number.isNaN(Date.parse(value));
  return true;
}

const maximumDistinctStrings = 64;

export interface JsonShape {
  count: number;
  readonly examples: JsonValue[];
  readonly formatMatches: Map<StringFormat, number>;
  items: JsonShape | undefined;
  readonly kinds: Set<JsonKind>;
  maximum: number;
  minimum: number;
  objectCount: number;
  readonly properties: Map<string, JsonShape>;
  stringCount: number;
  strings: Set<string> | undefined;
}

export function createJsonShape(): JsonShape {
  return {
    count: 0,
    examples: [],
    formatMatches: new Map(),
    items: undefined,
    kinds: new Set(),
    maximum: Number.NEGATIVE_INFINITY,
    minimum: Number.POSITIVE_INFINITY,
    objectCount: 0,
    properties: new Map(),
    stringCount: 0,
    strings: new Set(),
  };
}

function getJsonKind(value: JsonValue): JsonKind {
  if (value === null) return "null";
  if (isJsonArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value === "boolean" ? "boolean" : typeof value === "string" ? "string" : "object";
}

export function addJsonSample<Shape extends JsonShape>(shape: Shape, value: JsonValue): Shape {
  const pending: Array<{ readonly shape: JsonShape; readonly value: JsonValue }> = [
    { shape, value },
  ];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const target = next.shape;
    const sample = next.value;
    const kind = getJsonKind(sample);
    target.count += 1;
    target.kinds.add(kind);
    if (
      target.examples.length < 3 &&
      kind !== "object" &&
      kind !== "array" &&
      !target.examples.includes(sample)
    ) {
      target.examples.push(sample);
    }
    if (typeof sample === "number") {
      target.minimum = Math.min(target.minimum, sample);
      target.maximum = Math.max(target.maximum, sample);
    } else if (typeof sample === "string") {
      target.stringCount += 1;
      if (target.strings) {
        target.strings.add(sample);
        if (target.strings.size > maximumDistinctStrings) target.strings = undefined;
      }
      for (const format of stringFormats) {
        if (matchesStringFormat(sample, format)) {
          target.formatMatches.set(format, (target.formatMatches.get(format) ?? 0) + 1);
        }
      }
    } else if (isJsonArray(sample)) {
      target.items ??= createJsonShape();
      for (const item of sample) pending.push({ shape: target.items, value: item });
    } else if (sample !== null && typeof sample === "object") {
      target.objectCount += 1;
      for (const [key, propertyValue] of Object.entries(sample)) {
        let propertyShape = target.properties.get(key);
        if (!propertyShape) {
          propertyShape = createJsonShape();
          target.properties.set(key, propertyShape);
        }
        pending.push({ shape: propertyShape, value: propertyValue });
      }
    }
  }
  return shape;
}

export function isRequiredProperty(
  shape: { readonly objectCount: number },
  propertyShape: { readonly count: number },
) {
  return propertyShape.count >= shape.objectCount;
}

export function getCommonStringFormat<Shape extends JsonShape>(
  shape: Readonly<Shape>,
): StringFormat | undefined {
  if (shape.stringCount === 0) return undefined;
  return stringFormats.find(function matchedEveryString(format) {
    return shape.formatMatches.get(format) === shape.stringCount;
  });
}

export type JsonSamplesResult =
  | Exclude<JsonDocumentResult, { readonly status: "valid" }>
  | { readonly status: "valid"; readonly samples: readonly JsonValue[] };

export function readJsonSamples(text: string): JsonSamplesResult {
  const document = parseJsonDocument(text);
  if (document.status === "valid") return { status: "valid", samples: [document.value] };
  if (document.status === "empty") return document;
  const lines = text.split(/\r?\n/u).filter(function hasContent(line) {
    return line.trim() !== "";
  });
  if (lines.length < 2) return document;
  try {
    return {
      status: "valid",
      samples: lines.map(function parseLine(line) {
        return parseJsonValue(line);
      }),
    };
  } catch {
    return document;
  }
}
