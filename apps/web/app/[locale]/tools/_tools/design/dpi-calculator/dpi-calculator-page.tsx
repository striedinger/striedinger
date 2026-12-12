import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { dpiCalculatorMessageKeys } from "./dpi-calculator-messages";
import { LazyDpiCalculator } from "./lazy-dpi-calculator";

export default async function DpiCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyDpiCalculator messages={pickMessages(translate, dpiCalculatorMessageKeys)} />;
}
