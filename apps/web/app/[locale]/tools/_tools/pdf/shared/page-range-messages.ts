import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PageRangeError } from "./page-ranges";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

/** The strings `describePageRangeError` needs; spread them into a tool's message keys. */
export const pageRangeMessageKeys = [
  "Enter pages such as 1-3, 5, 8-.",
  "“{range}” is not a page range.",
  "“{range}” is outside pages 1–{count}.",
] as const;

type PageRangeMessageKey = (typeof pageRangeMessageKeys)[number];

/** Explains why a typed page range cannot be used, in the reader's language. */
export function describePageRangeError(
  error: PageRangeError,
  pageCount: number,
  messages: ToolMessages<PageRangeMessageKey>,
) {
  if (error.kind === "empty") return messages["Enter pages such as 1-3, 5, 8-."];
  if (error.kind === "invalid") {
    return formatMessage(messages["“{range}” is not a page range."], { range: error.token });
  }
  return formatMessage(messages["“{range}” is outside pages 1–{count}."], {
    count: pageCount,
    range: error.token,
  });
}
