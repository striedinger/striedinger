import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeFormatterMessageKey } from "./code-formatter-messages";
import type { FormatCodeResult } from "./format-code";
import type { XmlErrorKind } from "./xml-format";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

const xmlErrorMessages: Readonly<Record<XmlErrorKind, CodeFormatterMessageKey>> = {
  "mismatched-tag": "Expected </{name}> before this closing tag.",
  "unclosed-tag": "<{name}> is never closed.",
  "unexpected-close": "</{name}> has no matching opening tag.",
  unterminated: "A tag, comment, or section is not closed.",
};

/** Explains a formatting error with its position, translating the errors this tool detects itself. */
export function describeFormatError(
  result: Extract<FormatCodeResult, { status: "error" }>,
  messages: ToolMessages<CodeFormatterMessageKey>,
) {
  const parts: string[] = [];
  if (result.line !== null) {
    parts.push(
      formatMessage(messages["Line {line}, column {column}"], {
        column: result.column ?? 1,
        line: result.line,
      }),
    );
  }
  if (result.xmlError) {
    parts.push(
      formatMessage(messages[xmlErrorMessages[result.xmlError.kind]], {
        name: result.xmlError.tagName,
      }),
    );
  } else {
    parts.push(messages["The code could not be formatted."]);
    if (result.detail) parts.push(result.detail);
  }
  return parts.join(" · ");
}
