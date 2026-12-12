import type { JsonValue } from "../../../../json/types";

import { isJsonArray } from "../../../../json/types";
import { countCodePoints } from "../shared/count-code-points";
import { matchesStringFormat } from "../shared/json-shape";
import { getOwnProperty } from "../shared/own-property";

export type SchemaViolation =
  | { readonly keyword: "additionalProperties"; readonly property: string }
  | { readonly keyword: "anyOf" | "const" | "enum" | "false" | "not" | "uniqueItems" }
  | { readonly keyword: "format"; readonly format: string }
  | {
      readonly keyword:
        | "exclusiveMaximum"
        | "exclusiveMinimum"
        | "maximum"
        | "maxItems"
        | "maxLength"
        | "maxProperties"
        | "minimum"
        | "minItems"
        | "minLength"
        | "minProperties"
        | "multipleOf";
      readonly limit: number;
    }
  | { readonly keyword: "oneOf"; readonly count: number }
  | { readonly keyword: "pattern"; readonly pattern: string }
  | { readonly keyword: "ref"; readonly reference: string }
  | { readonly keyword: "required"; readonly property: string }
  | { readonly keyword: "type"; readonly expected: string; readonly actual: string };

export interface SchemaError {
  readonly instancePath: string;
  readonly violation: SchemaViolation;
}

type Schema = boolean | Readonly<Record<string, JsonValue>>;

const maximumErrors = 500;
const maximumDepth = 200;

export function validateJsonSchema(document: JsonValue, schema: JsonValue): SchemaError[] {
  const root = schema;
  const errors: SchemaError[] = [];

  function resolveReference(reference: string): Schema | undefined {
    if (!reference.startsWith("#")) return undefined;
    let target: JsonValue | undefined = root;
    for (const rawSegment of reference.slice(1).split("/").slice(1)) {
      const segment = decodeURIComponent(rawSegment).replaceAll("~1", "/").replaceAll("~0", "~");
      if (target === null || typeof target !== "object") return undefined;
      target = isJsonArray(target) ? target[Number(segment)] : getOwnProperty(target, segment);
    }
    return isSchema(target) ? target : undefined;
  }

  function check(
    value: JsonValue,
    current: Schema,
    path: string,
    output: Readonly<Pick<SchemaError[], "push" | "length">>,
    depth: number,
  ) {
    if (output.length >= maximumErrors || depth > maximumDepth) return;
    function fail(violation: SchemaViolation, instancePath = path) {
      output.push({ instancePath, violation });
    }
    if (current === true) return;
    if (current === false) {
      fail({ keyword: "false" });
      return;
    }

    const reference = current["$ref"];
    if (typeof reference === "string") {
      const target = resolveReference(reference);
      if (target === undefined) fail({ keyword: "ref", reference });
      else check(value, target, path, output, depth + 1);
    }

    const actualType = describeType(value);
    const { type } = current;
    if (type !== undefined) {
      const expectedTypes = (isJsonArray(type) ? type : [type]).filter(function isString(item) {
        return typeof item === "string";
      });
      const matches = expectedTypes.some(function matchesType(expected) {
        return (
          expected === actualType ||
          (expected === "number" && actualType === "integer") ||
          (expected === "integer" && typeof value === "number" && Number.isInteger(value))
        );
      });
      if (!matches) {
        fail({ keyword: "type", expected: expectedTypes.join(" | "), actual: actualType });
        return;
      }
    }

    if (isJsonArray(current["enum"])) {
      const allowed = current["enum"];
      if (
        !allowed.some(function equalsValue(option) {
          return deepEqual(option, value);
        })
      ) {
        fail({ keyword: "enum" });
      }
    }
    if ("const" in current && !deepEqual(current["const"], value)) {
      fail({ keyword: "const" });
    }

    if (typeof value === "number") checkNumber(value, current, fail);
    if (typeof value === "string") checkString(value, current, fail);
    if (isJsonArray(value)) {
      checkCount(value.length, current, "minItems", "maxItems", fail);
      if (current["uniqueItems"] === true && hasDuplicates(value)) fail({ keyword: "uniqueItems" });
      const prefixItems = isJsonArray(current["prefixItems"]) ? current["prefixItems"] : [];
      for (const [index, item] of value.entries()) {
        const itemSchema = index < prefixItems.length ? prefixItems[index] : current["items"];
        if (isSchema(itemSchema)) check(item, itemSchema, `${path}/${index}`, output, depth + 1);
      }
    }
    if (value !== null && typeof value === "object" && !isJsonArray(value)) {
      const keys = Object.keys(value);
      checkCount(keys.length, current, "minProperties", "maxProperties", fail);
      if (isJsonArray(current["required"])) {
        for (const property of current["required"]) {
          if (typeof property === "string" && !Object.hasOwn(value, property)) {
            fail({ keyword: "required", property });
          }
        }
      }
      const properties = isObject(current["properties"]) ? current["properties"] : {};
      const patternProperties = isObject(current["patternProperties"])
        ? current["patternProperties"]
        : {};
      for (const key of keys) {
        const childPath = `${path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;
        const child = value[key] ?? null;
        let isDeclared = false;
        const propertySchema = properties[key];
        if (Object.hasOwn(properties, key) && isSchema(propertySchema)) {
          isDeclared = true;
          check(child, propertySchema, childPath, output, depth + 1);
        }
        for (const [pattern, patternSchema] of Object.entries(patternProperties)) {
          if (safeTest(pattern, key) && isSchema(patternSchema)) {
            isDeclared = true;
            check(child, patternSchema, childPath, output, depth + 1);
          }
        }
        if (!isDeclared && current["additionalProperties"] !== undefined) {
          if (current["additionalProperties"] === false) {
            fail({ keyword: "additionalProperties", property: key });
          } else if (isSchema(current["additionalProperties"])) {
            check(child, current["additionalProperties"], childPath, output, depth + 1);
          }
        }
      }
    }

    if (isJsonArray(current["allOf"])) {
      for (const part of current["allOf"]) {
        if (isSchema(part)) check(value, part, path, output, depth + 1);
      }
    }
    if (isJsonArray(current["anyOf"])) {
      const matchesAny = current["anyOf"].some(function passes(part) {
        return isSchema(part) && countErrors(value, part, path, depth) === 0;
      });
      if (!matchesAny) fail({ keyword: "anyOf" });
    }
    if (isJsonArray(current["oneOf"])) {
      const count = current["oneOf"].filter(function passes(part) {
        return isSchema(part) && countErrors(value, part, path, depth) === 0;
      }).length;
      if (count !== 1) fail({ keyword: "oneOf", count });
    }
    if (isSchema(current["not"]) && countErrors(value, current["not"], path, depth) === 0) {
      fail({ keyword: "not" });
    }
  }

  function countErrors(value: JsonValue, part: Readonly<Schema>, path: string, depth: number) {
    const scratch: SchemaError[] = [];
    check(value, part, path, scratch, depth + 1);
    return scratch.length;
  }

  if (!isSchema(schema)) return [{ instancePath: "", violation: { keyword: "false" } }];
  check(document, schema, "", errors, 0);
  return errors;
}

function checkNumber(
  value: number,
  schema: Readonly<Record<string, JsonValue>>,
  fail: (violation: SchemaViolation) => void,
) {
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf } = schema;
  if (typeof minimum === "number" && value < minimum) fail({ keyword: "minimum", limit: minimum });
  if (typeof maximum === "number" && value > maximum) fail({ keyword: "maximum", limit: maximum });
  if (typeof exclusiveMinimum === "number" && value <= exclusiveMinimum) {
    fail({ keyword: "exclusiveMinimum", limit: exclusiveMinimum });
  }
  if (typeof exclusiveMaximum === "number" && value >= exclusiveMaximum) {
    fail({ keyword: "exclusiveMaximum", limit: exclusiveMaximum });
  }
  if (typeof multipleOf === "number" && multipleOf > 0) {
    const quotient = value / multipleOf;
    if (Math.abs(quotient - Math.round(quotient)) > 1e-9)
      fail({ keyword: "multipleOf", limit: multipleOf });
  }
}

function checkString(
  value: string,
  schema: Readonly<Record<string, JsonValue>>,
  fail: (violation: SchemaViolation) => void,
) {
  const length = countCodePoints(value);
  checkCount(length, schema, "minLength", "maxLength", fail);
  if (typeof schema["pattern"] === "string" && !safeTest(schema["pattern"], value)) {
    fail({ keyword: "pattern", pattern: schema["pattern"] });
  }
  if (typeof schema["format"] === "string" && !matchesStringFormat(value, schema["format"])) {
    fail({ keyword: "format", format: schema["format"] });
  }
}

function checkCount(
  count: number,
  schema: Readonly<Record<string, JsonValue>>,
  minimumKeyword: "minItems" | "minLength" | "minProperties",
  maximumKeyword: "maxItems" | "maxLength" | "maxProperties",
  fail: (violation: SchemaViolation) => void,
) {
  const minimum = schema[minimumKeyword];
  const maximum = schema[maximumKeyword];
  if (typeof minimum === "number" && count < minimum)
    fail({ keyword: minimumKeyword, limit: minimum });
  if (typeof maximum === "number" && count > maximum)
    fail({ keyword: maximumKeyword, limit: maximum });
}

function isObject(value: JsonValue | undefined): value is Record<string, JsonValue> {
  return value !== null && typeof value === "object" && !isJsonArray(value);
}

function isSchema(value: JsonValue | undefined): value is Schema {
  return typeof value === "boolean" || isObject(value);
}

function describeType(value: JsonValue) {
  if (value === null) return "null";
  if (isJsonArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function safeTest(pattern: string, text: string) {
  try {
    return new RegExp(pattern, "u").test(text);
  } catch {
    return true;
  }
}

function deepEqual(left: JsonValue | undefined, right: JsonValue | undefined): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (isJsonArray(left))
    return (
      isJsonArray(right) &&
      left.length === right.length &&
      left.every(function equalElement(item, index) {
        return deepEqual(item, right[index]);
      })
    );
  if (isJsonArray(right)) return false;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every(function matchesKey(key) {
    return Object.hasOwn(right, key) && deepEqual(left[key], right[key]);
  });
}

function hasDuplicates(items: readonly JsonValue[]) {
  const seen = new Set<string>();
  for (const item of items) {
    const key = JSON.stringify(sortKeys(item));
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

function sortKeys(value: JsonValue): JsonValue {
  if (isJsonArray(value))
    return value.map(function mapSortKeys(entryValue) {
      return sortKeys(entryValue);
    });
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map(function sortEntry(key) {
        return [key, sortKeys(value[key] ?? null)];
      }),
  );
}
