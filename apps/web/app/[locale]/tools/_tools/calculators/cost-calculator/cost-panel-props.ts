import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CostCalculatorMessageKey } from "./cost-calculator-messages";

export interface CostPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<CostCalculatorMessageKey>;
}
