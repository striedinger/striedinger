import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyMathToolkit } from "./lazy-math-toolkit";
import { mathToolkitMessageKeys } from "./math-toolkit-messages";

export default async function MathToolkitPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyMathToolkit locale={locale} messages={pickMessages(translate, mathToolkitMessageKeys)} />
  );
}
