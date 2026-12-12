import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MathToolkitMessageKey } from "./math-toolkit-messages";

export interface MathPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<MathToolkitMessageKey>;
}
