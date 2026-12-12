import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CostCalculatorMessageKey } from "./cost-calculator-messages";

export interface CostPanelProps {
  currency: string;
  locale: string;
  messages: ToolMessages<CostCalculatorMessageKey>;
}
