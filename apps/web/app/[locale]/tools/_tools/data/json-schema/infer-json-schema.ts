import type { JsonValue } from "../../../../json/types";
import type { JsonKind, JsonShape } from "../shared/json-shape";

import {
  addJsonSample,
  createJsonShape,
  getCommonStringFormat,
  isRequiredProperty,
} from "../shared/json-shape";
import { setOwnProperty } from "../shared/own-property";

export interface SchemaInferenceOptions {
  /** Forbids properties that no sample had. */
  closedObjects: boolean;
  /** Lists the values of a string field that only ever took a few. */
  detectEnums: boolean;
  detectFormats: boolean;
  includeExamples: boolean;
  title: string;
}

const maximumEnumValues = 8;
const kindOrder: readonly JsonKind[] = [
  "object",
  "array",
  "string",
  "number",
  "integer",
  "boolean",
  "null",
];

/** Infers a JSON Schema (draft 2020-12) that every sample satisfies. */
export function inferJsonSchema(
  samples: readonly JsonValue[],
  options: SchemaInferenceOptions,
): Record<string, JsonValue> {
  const shape = createJsonShape();
  for (const sample of samples) addJsonSample(shape, sample);
  const schema: Record<string, JsonValue> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
  };
  if (options.title.trim()) schema["title"] = options.title.trim();
  return { ...schema, ...describeShape(shape, options) };
}

function describeShape(
  shape: JsonShape,
  options: SchemaInferenceOptions,
): Record<string, JsonValue> {
  const kinds = new Set(shape.kinds);
  if (kinds.has("integer") && kinds.has("number")) kinds.delete("integer");
  const types = kindOrder.filter(function isPresent(kind) {
    return kinds.has(kind);
  });
  const schema: Record<string, JsonValue> = {};
  if (types.length === 1) schema["type"] = types[0] ?? "null";
  else if (types.length > 1) schema["type"] = types;

  if (kinds.has("object")) {
    const properties: Record<string, JsonValue> = {};
    const required: string[] = [];
    for (const [key, propertyShape] of shape.properties) {
      setOwnProperty(properties, key, describeShape(propertyShape, options));
      if (isRequiredProperty(shape, propertyShape)) required.push(key);
    }
    schema["properties"] = properties;
    if (required.length > 0) schema["required"] = required;
    if (options.closedObjects) schema["additionalProperties"] = false;
  }

  if (kinds.has("array")) {
    schema["items"] = shape.items ? describeShape(shape.items, options) : {};
  }

  if (kinds.has("string")) {
    const format = options.detectFormats ? getCommonStringFormat(shape) : undefined;
    if (format) schema["format"] = format;
    const distinct = shape.strings;
    if (
      options.detectEnums &&
      !format &&
      distinct &&
      types.length === 1 &&
      distinct.size <= maximumEnumValues &&
      shape.stringCount > distinct.size
    ) {
      schema["enum"] = [...distinct].toSorted();
    }
  }

  if (options.includeExamples && shape.examples.length > 0 && schema["enum"] === undefined) {
    schema["examples"] = shape.examples;
  }
  return schema;
}
