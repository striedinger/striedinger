import type { JsonParseResult } from "./types";

import { parseJsonValue } from "./json-value";

export function parseJson(value: string): JsonParseResult {
  if (!value.trim()) {
    return { status: "empty" };
  }

  try {
    return { status: "valid", value: parseJsonValue(value) };
  } catch (error) {
    return {
      status: "invalid",
      error: error instanceof Error ? error.message : "",
    };
  }
}
