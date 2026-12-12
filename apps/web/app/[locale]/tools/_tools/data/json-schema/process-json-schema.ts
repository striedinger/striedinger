import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { SchemaInferenceOptions } from "./infer-json-schema";
import type { SchemaError } from "./validate-json-schema";

import { readJsonSamples } from "../shared/json-shape";
import { parseJsonDocument } from "../shared/parse-json-document";
import { inferJsonSchema } from "./infer-json-schema";
import { validateJsonSchema } from "./validate-json-schema";

export type JsonSchemaRequest =
  | { readonly mode: "infer"; readonly input: string; readonly options: SchemaInferenceOptions }
  | { readonly mode: "validate"; readonly input: string; readonly schema: string };

export type JsonSchemaResponse =
  | { readonly status: "empty" }
  | {
      readonly status: "invalid";
      readonly source: "document" | "schema";
      readonly error: JsonSyntaxError;
    }
  | { readonly status: "inferred"; readonly schema: string; readonly sampleCount: number }
  | { readonly status: "validated"; readonly errors: readonly SchemaError[] };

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
