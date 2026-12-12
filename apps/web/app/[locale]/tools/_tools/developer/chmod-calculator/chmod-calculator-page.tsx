import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { chmodCalculatorMessageKeys } from "./chmod-calculator-messages";
import { LazyChmodCalculator } from "./lazy-chmod-calculator";

export default async function ChmodCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyChmodCalculator messages={pickMessages(translate, chmodCalculatorMessageKeys)} />;
}
