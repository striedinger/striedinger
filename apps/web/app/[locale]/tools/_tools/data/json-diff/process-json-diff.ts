import type { JsonValue } from "../../../../json/types";
import type { JsonSyntaxError } from "../shared/parse-json-document";
import type { JsonDiffOptions } from "./diff-json";
import type { JsonLine } from "./json-lines";

import { formatJsonPath } from "../shared/format-json-path";
import { parseJsonDocument } from "../shared/parse-json-document";
import { diffJson } from "./diff-json";
import { getSideMarks, renderJsonLines } from "./json-lines";

export interface JsonDiffRequest extends JsonDiffOptions {
  readonly after: string;
  readonly before: string;
}

export interface JsonDiffRow {
  readonly after: string | undefined;
  readonly before: string | undefined;
  readonly id: number;
  readonly kind: "added" | "changed" | "removed";
  readonly path: string;
}

export type JsonDiffResponse =
  | { readonly status: "empty" }
  | {
      readonly status: "invalid";
      readonly afterError: JsonSyntaxError | undefined;
      readonly beforeError: JsonSyntaxError | undefined;
    }
  | {
      readonly status: "valid";
      readonly afterLines: readonly JsonLine[];
      readonly beforeLines: readonly JsonLine[];
      readonly counts: {
        readonly added: number;
        readonly changed: number;
        readonly removed: number;
      };
      readonly linesTruncated: boolean;
      readonly patch: string;
      readonly rows: readonly JsonDiffRow[];
    };

const maximumRows = 1_000;
const maximumPreviewCharacters = 300;

function preview(value: Readonly<JsonValue>) {
  const text = JSON.stringify(value);
  return text.length > maximumPreviewCharacters
    ? `${text.slice(0, maximumPreviewCharacters)}…`
    : text;
}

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
