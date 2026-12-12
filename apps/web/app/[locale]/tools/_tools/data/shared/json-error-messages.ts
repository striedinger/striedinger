import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonSyntaxError } from "./parse-json-document";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

export const jsonErrorMessageKeys = [
  "Line {line}, column {column}: unexpected “{found}”",
  "Line {line}, column {column}: unexpected end of input",
] as const;

type JsonErrorMessageKey = (typeof jsonErrorMessageKeys)[number];

export function describeJsonSyntaxError(
  error: JsonSyntaxError,
  messages: ToolMessages<JsonErrorMessageKey>,
) {
  const template = error.found
    ? messages["Line {line}, column {column}: unexpected “{found}”"]
    : messages["Line {line}, column {column}: unexpected end of input"];
  return formatMessage(template, { line: error.line, column: error.column, found: error.found });
}
