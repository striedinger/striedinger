import { describe, expect, it } from "vitest";

import type { SchemaInferenceOptions } from "./infer-json-schema";

import { inferJsonSchema } from "./infer-json-schema";
import { processJsonSchema } from "./process-json-schema";
import { validateJsonSchema } from "./validate-json-schema";

const options: SchemaInferenceOptions = {
  closedObjects: false,
  detectEnums: true,
  detectFormats: true,
  includeExamples: false,
  title: "",
};

describe("inferJsonSchema", function () {
  it("merges array items, marking only properties every item has as required", function () {
    const schema = inferJsonSchema(
      [
        [
          { id: 1, email: "a@example.com", score: 1, role: "admin", tags: [] },
          { id: 2, email: "b@example.com", score: 2.5, role: "user", nickname: null },
          { id: 3, email: "c@example.com", score: 3, role: "user" },
        ],
      ],
      options,
    );
    expect(schema).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          email: { type: "string", format: "email" },
          score: { type: "number" },
          role: { type: "string", enum: ["admin", "user"] },
          tags: { type: "array", items: {} },
          nickname: { type: "null" },
        },
        required: ["id", "email", "score", "role"],
      },
    });
  });

  it("detects formats, mixed types, and adds examples and closed objects on request", function () {
    const schema = inferJsonSchema(
      [
        {
          at: "2024-05-01T10:00:00Z",
          id: "0b6c5c1e-3c1a-4c55-9a7e-0b2f8e6e0d11",
          ip: "10.0.0.1",
          v: 1,
        },
        {
          at: "2024-05-02T11:30:00+02:00",
          id: "6f1c2c1e-3c1a-4c55-9a7e-0b2f8e6e0d12",
          ip: "192.168.0.1",
          v: "x",
        },
      ],
      { ...options, includeExamples: true, closedObjects: true, title: "Event" },
    );
    expect(schema).toMatchObject({
      title: "Event",
      additionalProperties: false,
      properties: {
        at: { format: "date-time" },
        id: { format: "uuid" },
        ip: { format: "ipv4" },
        v: { type: ["string", "integer"], examples: [1, "x"] },
      },
    });
  });

  it("validates its own inference against every sample", function () {
    const samples = [
      { a: 1, b: ["x"] },
      { a: 2, c: { d: true } },
    ];
    const schema = inferJsonSchema(samples, { ...options, closedObjects: true });
    for (const sample of samples) expect(validateJsonSchema(sample, schema)).toEqual([]);
  });

  it("reads JSON Lines as several samples", function () {
    expect(
      processJsonSchema({ mode: "infer", input: '{"a":1}\n{"a":2,"b":true}', options }),
    ).toMatchObject({ status: "inferred", sampleCount: 2 });
  });
});

describe("validateJsonSchema", function () {
  const schema = {
    type: "object",
    required: ["name", "age"],
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 2, pattern: "^[A-Z]" },
      age: { type: "integer", minimum: 0, maximum: 150 },
      email: { type: "string", format: "email" },
      tags: { type: "array", items: { enum: ["a", "b"] }, maxItems: 2, uniqueItems: true },
      kind: { const: "person" },
      contact: { anyOf: [{ type: "string" }, { type: "number" }] },
      id: { oneOf: [{ type: "integer" }, { type: "number" }] },
      child: { $ref: "#" },
    },
  };

  it("accepts a valid document", function () {
    expect(
      validateJsonSchema({ name: "Ada", age: 36, tags: ["a"], kind: "person" }, schema),
    ).toEqual([]);
  });

  it("reports each failed keyword with the instance path", function () {
    const errors = validateJsonSchema(
      {
        name: "a",
        email: "not-an-email",
        tags: ["a", "a", "c"],
        kind: "robot",
        contact: true,
        id: 1,
        extra: 1,
        child: { name: "Bo", age: -1 },
      },
      schema,
    );
    expect(
      errors.map(function describeError(error) {
        return `${error.instancePath} ${error.violation.keyword}`;
      }),
    ).toEqual([
      " required",
      "/name minLength",
      "/name pattern",
      "/email format",
      "/tags maxItems",
      "/tags uniqueItems",
      "/tags/2 enum",
      "/kind const",
      "/contact anyOf",
      "/id oneOf",
      " additionalProperties",
      "/child/age minimum",
    ]);
  });

  it("reports type mismatches with the expected and actual types", function () {
    expect(validateJsonSchema("x", { type: ["number", "null"] })).toEqual([
      {
        instancePath: "",
        violation: { keyword: "type", expected: "number | null", actual: "string" },
      },
    ]);
  });
});
