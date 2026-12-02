import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { ipCalculatorMessageKeys } from "./ip-calculator-messages";
import { LazyIpCalculator } from "./lazy-ip-calculator";

export default async function IpCalculatorPage({ locale }: ToolPageProps) {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyIpCalculator locale={locale} messages={pickMessages(translate, ipCalculatorMessageKeys)} />
  );
}
