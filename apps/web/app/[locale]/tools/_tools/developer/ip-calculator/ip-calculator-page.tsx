import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { ipCalculatorMessageKeys } from "./ip-calculator-messages";
import { LazyIpCalculator } from "./lazy-ip-calculator";

export default async function IpCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyIpCalculator locale={locale} messages={pickMessages(translate, ipCalculatorMessageKeys)} />
  );
}
