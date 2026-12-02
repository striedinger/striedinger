import type { JsonSyntaxError } from "../shared/parse-json-document";

import { formatJsonPath } from "../shared/format-json-path";
import { parseJsonDocument } from "../shared/parse-json-document";
import { evaluateJsonPath, JsonPathSyntaxError } from "./evaluate-json-path";

export interface JsonPathRequest {
  input: string;
  query: string;
}

export interface JsonPathResultRow {
  /** Identifies the row even when a union selects the same path twice. */
  id: number;
  path: string;
  /** The value as compact JSON, shortened for display. */
  preview: string;
}

export type JsonPathResponse =
  | { status: "empty" }
  | { status: "invalid-json"; error: JsonSyntaxError }
  | { status: "invalid-query"; position: number }
  | {
      status: "valid";
      /** Every selected value as a JSON array. */
      json: string;
      rows: JsonPathResultRow[];
      total: number;
      truncated: boolean;
    };

const maximumRows = 500;
const maximumPreviewCharacters = 400;

/** Parses the document and runs a JSONPath query against it. */
export function queryJson({ input, query }: JsonPathRequest): JsonPathResponse {
  const document = parseJsonDocument(input);
  if (document.status === "empty" || !query.trim()) return { status: "empty" };
  if (document.status === "invalid") return { status: "invalid-json", error: document.error };
  try {
    const { matches, truncated } = evaluateJsonPath(document.value, query);
    return {
      status: "valid",
      total: matches.length,
      truncated,
      json: JSON.stringify(
        matches.map(function selectValue(match) {
          return match.value;
        }),
        null,
        2,
      ),
      rows: matches.slice(0, maximumRows).map(function toRow(match, id) {
        const preview = JSON.stringify(match.value);
        return {
          id,
          path: formatJsonPath(match.path),
          preview:
            preview.length > maximumPreviewCharacters
              ? `${preview.slice(0, maximumPreviewCharacters)}…`
              : preview,
        };
      }),
    };
  } catch (error) {
    if (error instanceof JsonPathSyntaxError) {
      return { status: "invalid-query", position: error.position + 1 };
    }
    throw error;
  }
}
