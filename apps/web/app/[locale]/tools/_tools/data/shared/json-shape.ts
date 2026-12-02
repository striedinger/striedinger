import type { JsonValue } from "../../../../json/types";
import type { JsonDocumentResult } from "./parse-json-document";

import { parseJsonDocument } from "./parse-json-document";

export type JsonKind = "array" | "boolean" | "integer" | "null" | "number" | "object" | "string";

export type StringFormat = "date" | "date-time" | "email" | "ipv4" | "uri" | "uuid";

const stringFormatPatterns: Readonly<Record<StringFormat, RegExp>> = {
  "date-time": /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/,
  date: /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  uri: /^[a-z][\d+.a-z-]*:\/\/\S+$/i,
  uuid: /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
  ipv4: /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/,
};

const stringFormats = Object.keys(stringFormatPatterns) as StringFormat[];

/** True when a string matches a JSON Schema format this tool recognizes. */
export function matchesStringFormat(value: string, format: string) {
  const pattern = stringFormatPatterns[format as StringFormat] as RegExp | undefined;
  if (!pattern) return true;
  if (!pattern.test(value)) return false;
  if (format === "date" || format === "date-time") return !Number.isNaN(Date.parse(value));
  return true;
}

const maximumDistinctStrings = 64;

/** What every sample seen at one position of a JSON document had in common. */
export interface JsonShape {
  /** How many samples had a value at this position. */
  count: number;
  examples: JsonValue[];
  formatMatches: Map<StringFormat, number>;
  items: JsonShape | undefined;
  kinds: Set<JsonKind>;
  maximum: number;
  minimum: number;
  objectCount: number;
  properties: Map<string, JsonShape>;
  stringCount: number;
  /** Distinct strings, or `undefined` once there are too many to be an enumeration. */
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
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value as "boolean" | "object" | "string";
}

/** Merges one more sample into a shape, recursing into object properties and array items. */
export function addJsonSample(shape: JsonShape, value: JsonValue) {
  const pending: Array<{ shape: JsonShape; value: JsonValue }> = [{ shape, value }];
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
    } else if (Array.isArray(sample)) {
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
}

/** True when the property was present in every object seen at this position. */
export function isRequiredProperty(shape: JsonShape, propertyShape: JsonShape) {
  return propertyShape.count >= shape.objectCount;
}

/** The format every string at this position matched, preferring the most specific. */
export function getCommonStringFormat(shape: JsonShape): StringFormat | undefined {
  if (shape.stringCount === 0) return undefined;
  return stringFormats.find(function matchedEveryString(format) {
    return shape.formatMatches.get(format) === shape.stringCount;
  });
}

export type JsonSamplesResult =
  | Exclude<JsonDocumentResult, { status: "valid" }>
  | { status: "valid"; samples: JsonValue[] };

/** Reads one JSON document, or many as JSON Lines, as samples of the same structure. */
export function readJsonSamples(text: string): JsonSamplesResult {
  const document = parseJsonDocument(text);
  if (document.status === "valid") return { status: "valid", samples: [document.value] };
  if (document.status === "empty") return document;
  const lines = text.split(/\r?\n/).filter(function hasContent(line) {
    return line.trim() !== "";
  });
  if (lines.length < 2) return document;
  try {
    return {
      status: "valid",
      samples: lines.map(function parseLine(line) {
        return JSON.parse(line) as JsonValue;
      }),
    };
  } catch {
    return document;
  }
}
