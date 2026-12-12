import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { dateCalculatorMessageKeys } from "./date-calculator-messages";
import { LazyDateCalculator } from "./lazy-date-calculator";

export default async function DateCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return (
    <LazyDateCalculator
      locale={locale}
      messages={pickMessages(translate, dateCalculatorMessageKeys)}
    />
  );
}
