import { describe, expect, it } from "vitest";

import type { JsonValue } from "../../../../json/types";
import type { JsonTransformRequest } from "./transform-json";

import { flattenJson } from "../shared/flatten-json";
import { sortJsonKeys, transformJson, unflattenJson } from "./transform-json";

function request(
  input: string,
  overrides: Partial<JsonTransformRequest> = {},
): JsonTransformRequest {
  return {
    input,
    operation: "format",
    indent: "2",
    naturalSort: false,
    pathStyle: "dot",
    delimiter: ".",
    ...overrides,
  };
}

function outputOf(input: string, overrides: Partial<JsonTransformRequest> = {}) {
  const result = transformJson(request(input, overrides));
  if (result.status !== "valid") throw new Error(`Expected a valid result, got ${result.status}`);
  return result.output;
}

describe("transformJson", function () {
  it("formats with spaces or tabs", function () {
    expect(outputOf('{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(outputOf('{"a":1}', { indent: "tab" })).toBe('{\n\t"a": 1\n}');
  });

  it("minifies and reports the bytes before and after", function () {
    const result = transformJson(request('{ "a" : 1 }', { operation: "minify" }));
    expect(result).toMatchObject({
      status: "valid",
      output: '{"a":1}',
      inputBytes: 11,
      outputBytes: 7,
    });
  });

  it("sorts keys recursively, optionally in natural order", function () {
    const input = '{"b":{"z":1,"a":2},"a":[{"d":1,"c":2}],"item10":0,"item2":0}';
    expect(outputOf(input, { operation: "sort", indent: "tab" }).replaceAll(/\s/g, "")).toBe(
      '{"a":[{"c":2,"d":1}],"b":{"a":2,"z":1},"item10":0,"item2":0}',
    );
    expect(
      Object.keys(JSON.parse(outputOf(input, { operation: "sort", naturalSort: true })) as object),
    ).toEqual(["a", "b", "item2", "item10"]);
  });

  it("reports syntax errors with their line and column", function () {
    expect(transformJson(request('{\n  "a": 1,\n  "b": }'))).toEqual({
      status: "invalid",
      error: { kind: "syntax", error: { line: 3, column: 8, found: "}" } },
    });
    expect(transformJson(request('{"a": [1, 2'))).toMatchObject({
      error: { kind: "syntax", error: { line: 1, column: 12, found: "" } },
    });
  });

  it("escapes text into a JSON string literal and back", function () {
    const text = 'He said "hi"\n\ttab \\ done';
    const escaped = outputOf(text, { operation: "escape" });
    expect(escaped).toBe('"He said \\"hi\\"\\n\\ttab \\\\ done"');
    expect(outputOf(escaped, { operation: "unescape" })).toBe(text);
    expect(outputOf(String.raw`line\nbreak`, { operation: "unescape" })).toBe("line\nbreak");
    expect(transformJson(request(String.raw`bad \x escape`, { operation: "unescape" }))).toEqual({
      status: "invalid",
      error: { kind: "not-string" },
    });
  });
});

describe("flattening", function () {
  const nested = { user: { name: "Ada", tags: ["a", "b"], empty: {} }, ok: true };

  it("writes dot and bracket paths", function () {
    expect(flattenJson(nested, "dot", ".")).toEqual({
      "user.name": "Ada",
      "user.tags.0": "a",
      "user.tags.1": "b",
      "user.empty": {},
      ok: true,
    });
    expect(Object.keys(flattenJson(nested, "bracket", "/"))).toEqual([
      "user/name",
      "user/tags[0]",
      "user/tags[1]",
      "user/empty",
      "ok",
    ]);
  });

  it("round-trips through unflatten in both styles", function () {
    for (const style of ["dot", "bracket"] as const) {
      expect(unflattenJson(flattenJson(nested, style, "_"), style, "_")).toEqual({ value: nested });
    }
    expect(unflattenJson(flattenJson([{ a: 1 }, [2]], "bracket", "."), "bracket", ".")).toEqual({
      value: [{ a: 1 }, [2]],
    });
  });

  it("keeps __proto__ keys as data when flattening, unflattening, and sorting", function () {
    const text = '{"__proto__":{"polluted":true},"a":{"__proto__":[1]}}';
    const parsed = JSON.parse(text) as JsonValue;
    const flat = flattenJson(parsed, "dot", ".");
    expect(Object.keys(flat)).toEqual(["__proto__.polluted", "a.__proto__.0"]);
    expect(JSON.stringify(unflattenJson(flat, "dot", "."))).toBe(`{"value":${text}}`);
    expect(JSON.stringify(sortJsonKeys(parsed, false))).toBe(text);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("reports keys that conflict with each other", function () {
    expect(unflattenJson({ a: 1, "a.b": 2 }, "dot", ".")).toEqual({ conflict: "a.b" });
    expect(transformJson(request("[1]", { operation: "unflatten" }))).toEqual({
      status: "invalid",
      error: { kind: "not-flat" },
    });
  });
});
