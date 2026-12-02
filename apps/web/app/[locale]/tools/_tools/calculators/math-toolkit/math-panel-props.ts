import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MathToolkitMessageKey } from "./math-toolkit-messages";

/** What every math toolkit mode receives from the screen. */
export interface MathPanelProps {
  locale: string;
  messages: ToolMessages<MathToolkitMessageKey>;
}
