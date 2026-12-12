import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MathToolkitMessageKey } from "./math-toolkit-messages";

export interface MathPanelProps {
  locale: string;
  messages: ToolMessages<MathToolkitMessageKey>;
}
