import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiffCheckerMessageKey } from "./diff-checker-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

/** Labels a run of hidden unchanged lines. */
export function describeSkippedLines(count: number, messages: ToolMessages<DiffCheckerMessageKey>) {
  return formatMessage(messages["{count} unchanged lines"], { count: count.toLocaleString() });
}
