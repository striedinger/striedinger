import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { TypeScriptOptions } from "./generate-typescript";

import { readJsonSamples } from "../shared/json-shape";
import { generateTypeScript } from "./generate-typescript";

export interface TypeScriptRequest {
  input: string;
  options: TypeScriptOptions;
}

export type TypeScriptResponse =
  | { status: "empty" }
  | { status: "invalid"; error: JsonSyntaxError }
  | { status: "valid"; code: string; sampleCount: number };

/** Reads JSON or JSON Lines samples and generates their types. */
export function processTypeScript({ input, options }: TypeScriptRequest): TypeScriptResponse {
  const samples = readJsonSamples(input);
  if (samples.status !== "valid") return samples;
  return {
    status: "valid",
    code: generateTypeScript(samples.samples, options),
    sampleCount: samples.samples.length,
  };
}
