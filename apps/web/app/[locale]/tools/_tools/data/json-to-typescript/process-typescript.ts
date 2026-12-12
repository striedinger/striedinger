import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { TypeScriptOptions } from "./generate-typescript";

import { readJsonSamples } from "../shared/json-shape";
import { generateTypeScript } from "./generate-typescript";

export interface TypeScriptRequest {
  readonly input: string;
  readonly options: TypeScriptOptions;
}

export type TypeScriptResponse =
  | { readonly status: "empty" }
  | { readonly status: "invalid"; readonly error: JsonSyntaxError }
  | { readonly status: "valid"; readonly code: string; readonly sampleCount: number };

export function processTypeScript({ input, options }: TypeScriptRequest): TypeScriptResponse {
  const samples = readJsonSamples(input);
  if (samples.status !== "valid") return samples;
  return {
    status: "valid",
    code: generateTypeScript(samples.samples, options),
    sampleCount: samples.samples.length,
  };
}
