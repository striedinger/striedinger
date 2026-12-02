import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyTimeCalculator } from "./lazy-time-calculator";
import { timeCalculatorMessageKeys } from "./time-calculator-messages";

export default async function TimeCalculatorPage({ locale }: ToolPageProps) {
  const translate = await getUtilitiesToolsTranslator(locale);
  return (
    <LazyTimeCalculator
      locale={locale}
      messages={pickMessages(translate, timeCalculatorMessageKeys)}
    />
  );
}
