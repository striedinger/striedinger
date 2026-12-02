import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InvestmentCalculatorMessageKey } from "./investment-calculator-messages";

/** What every investment calculator mode receives from the screen. */
export interface InvestmentPanelProps {
  currency: string;
  locale: string;
  messages: ToolMessages<InvestmentCalculatorMessageKey>;
}
