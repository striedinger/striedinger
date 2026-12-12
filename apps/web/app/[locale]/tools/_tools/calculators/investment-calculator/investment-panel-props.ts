import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InvestmentCalculatorMessageKey } from "./investment-calculator-messages";

export interface InvestmentPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<InvestmentCalculatorMessageKey>;
}
