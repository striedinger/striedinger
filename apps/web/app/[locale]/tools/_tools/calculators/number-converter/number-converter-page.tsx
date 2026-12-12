import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyNumberConverter } from "./lazy-number-converter";
import { numberConverterMessageKeys } from "./number-converter-messages";

export default async function NumberConverterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyNumberConverter
      locale={locale}
      messages={pickMessages(translate, numberConverterMessageKeys)}
    />
  );
}
