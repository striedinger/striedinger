import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyUnitConverter } from "./lazy-unit-converter";
import { unitConverterMessageKeys } from "./unit-converter-messages";

export default async function UnitConverterPage({ locale }: ToolPageProps) {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyUnitConverter
      locale={locale}
      messages={pickMessages(translate, unitConverterMessageKeys)}
    />
  );
}
