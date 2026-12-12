import type { JsonParseResult, JsonValue } from "./types";

import { parseJson } from "./parse-json";
import { isJsonArray } from "./types";

const maximumPreviewNodes = 10_000;
const maximumPreviewDepth = 100;

export interface JsonWorkerRequest {
  readonly id: number;
  readonly input: string;
}

export interface JsonWorkerReply {
  readonly id: number;
  readonly input: string;
  readonly response: JsonWorkerResponse;
}

export interface JsonWorkerResponse {
  readonly formattedInput?: string | undefined;
  readonly result: JsonParseResult;
}

export function processJson(input: string): JsonWorkerResponse {
  const result = parseJson(input);

  if (result.status !== "valid") return { result };

  const previewable = canPreviewJson(result.value);
  if (!previewable) return { result: { status: "valid", value: null, previewable } };
  const formattedInput = JSON.stringify(result.value, null, 2);

  return {
    formattedInput: formattedInput.length <= 500_000 ? formattedInput : undefined,
    result: { ...result, previewable },
  };
}

function canPreviewJson(value: JsonValue): boolean {
  const pendingValues: Array<{ readonly depth: number; readonly value: JsonValue }> = [
    { depth: 0, value },
  ];
  let nodeCount = 0;

  for (
    let currentNode = pendingValues.pop();
    currentNode !== undefined;
    currentNode = pendingValues.pop()
  ) {
    nodeCount += 1;

    if (nodeCount > maximumPreviewNodes || currentNode.depth > maximumPreviewDepth) return false;

    const childDepth = currentNode.depth + 1;
    const childValues = isJsonArray(currentNode.value)
      ? currentNode.value
      : typeof currentNode.value === "object" && currentNode.value !== null
        ? Object.values(currentNode.value)
        : [];

    if (nodeCount + pendingValues.length + childValues.length > maximumPreviewNodes) return false;

    for (const childValue of childValues) {
      pendingValues.push({ depth: childDepth, value: childValue });
    }
  }

  return true;
}
