import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CostCalculatorMessageKey } from "./cost-calculator-messages";

/** What both cost calculator modes receive from the screen. */
export interface CostPanelProps {
  currency: string;
  locale: string;
  messages: ToolMessages<CostCalculatorMessageKey>;
}
