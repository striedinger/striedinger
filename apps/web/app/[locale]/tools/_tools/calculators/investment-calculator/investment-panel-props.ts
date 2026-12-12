import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InvestmentCalculatorMessageKey } from "./investment-calculator-messages";

export interface InvestmentPanelProps {
  currency: string;
  locale: string;
  messages: ToolMessages<InvestmentCalculatorMessageKey>;
}
