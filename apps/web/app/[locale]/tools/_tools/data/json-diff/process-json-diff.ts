import type { JsonValue } from "../../../../json/types";
import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { JsonDiffOptions } from "./diff-json";
import type { JsonLine } from "./json-lines";

import { formatJsonPath } from "../shared/format-json-path";
import { parseJsonDocument } from "../shared/parse-json-document";
import { diffJson } from "./diff-json";
import { getSideMarks, renderJsonLines } from "./json-lines";

export interface JsonDiffRequest extends JsonDiffOptions {
  after: string;
  before: string;
}

export interface JsonDiffRow {
  after: string | undefined;
  before: string | undefined;
  id: number;
  kind: "added" | "changed" | "removed";
  path: string;
}

export type JsonDiffResponse =
  | { status: "empty" }
  | {
      status: "invalid";
      afterError: JsonSyntaxError | undefined;
      beforeError: JsonSyntaxError | undefined;
    }
  | {
      status: "valid";
      afterLines: JsonLine[];
      beforeLines: JsonLine[];
      counts: { added: number; changed: number; removed: number };
      linesTruncated: boolean;
      patch: string;
      rows: JsonDiffRow[];
    };

const maximumRows = 1_000;
const maximumPreviewCharacters = 300;

function preview(value: JsonValue) {
  const text = JSON.stringify(value);
  return text.length > maximumPreviewCharacters
    ? `${text.slice(0, maximumPreviewCharacters)}…`
    : text;
}

/** Parses both documents and compares them, preparing the lists and views the tool shows. */
export function processJsonDiff(request: JsonDiffRequest): JsonDiffResponse {
  const before = parseJsonDocument(request.before);
  const after = parseJsonDocument(request.after);
  if (before.status === "invalid" || after.status === "invalid") {
    return {
      status: "invalid",
      beforeError: before.status === "invalid" ? before.error : undefined,
      afterError: after.status === "invalid" ? after.error : undefined,
    };
  }
  if (before.status === "empty" || after.status === "empty") return { status: "empty" };
  const { differences, patch } = diffJson(before.value, after.value, request);
  const counts = { added: 0, changed: 0, removed: 0 };
  for (const difference of differences) counts[difference.kind] += 1;
  const beforeLines = renderJsonLines(before.value, getSideMarks(differences, "before"));
  const afterLines = renderJsonLines(after.value, getSideMarks(differences, "after"));
  return {
    status: "valid",
    counts,
    patch: JSON.stringify(patch, null, 2),
    beforeLines: beforeLines.lines,
    afterLines: afterLines.lines,
    linesTruncated: beforeLines.truncated || afterLines.truncated,
    rows: differences.slice(0, maximumRows).map(function toRow(difference, id) {
      return {
        id,
        kind: difference.kind,
        path: formatJsonPath(difference.path),
        before: difference.kind === "added" ? undefined : preview(difference.before),
        after: difference.kind === "removed" ? undefined : preview(difference.after),
      };
    }),
  };
}
