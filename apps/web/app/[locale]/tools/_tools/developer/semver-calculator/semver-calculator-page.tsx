import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazySemverCalculator } from "./lazy-semver-calculator";
import { semverCalculatorMessageKeys } from "./semver-calculator-messages";

export default async function SemverCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazySemverCalculator
      locale={locale}
      messages={pickMessages(translate, semverCalculatorMessageKeys)}
    />
  );
}
