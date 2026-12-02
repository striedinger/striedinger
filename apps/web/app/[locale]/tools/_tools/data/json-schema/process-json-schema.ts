import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { SchemaInferenceOptions } from "./infer-json-schema";
import type { SchemaError } from "./validate-json-schema";

import { readJsonSamples } from "../shared/json-shape";
import { parseJsonDocument } from "../shared/parse-json-document";
import { inferJsonSchema } from "./infer-json-schema";
import { validateJsonSchema } from "./validate-json-schema";

export type JsonSchemaRequest =
  | { mode: "infer"; input: string; options: SchemaInferenceOptions }
  | { mode: "validate"; input: string; schema: string };

export type JsonSchemaResponse =
  | { status: "empty" }
  | { status: "invalid"; source: "document" | "schema"; error: JsonSyntaxError }
  | { status: "inferred"; schema: string; sampleCount: number }
  | { status: "validated"; errors: SchemaError[] };

/** Infers a schema from samples, or validates a document against a schema. */
export function processJsonSchema(request: JsonSchemaRequest): JsonSchemaResponse {
  if (request.mode === "infer") {
    const samples = readJsonSamples(request.input);
    if (samples.status === "empty") return { status: "empty" };
    if (samples.status === "invalid") {
      return { status: "invalid", source: "document", error: samples.error };
    }
    return {
      status: "inferred",
      schema: JSON.stringify(inferJsonSchema(samples.samples, request.options), null, 2),
      sampleCount: samples.samples.length,
    };
  }
  const schema = parseJsonDocument(request.schema);
  const document = parseJsonDocument(request.input);
  if (schema.status === "invalid")
    return { status: "invalid", source: "schema", error: schema.error };
  if (document.status === "invalid") {
    return { status: "invalid", source: "document", error: document.error };
  }
  if (schema.status === "empty" || document.status === "empty") return { status: "empty" };
  return { status: "validated", errors: validateJsonSchema(document.value, schema.value) };
}
