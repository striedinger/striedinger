import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { dataConverterMessageKeys } from "./data-converter-messages";
import { LazyDataConverter } from "./lazy-data-converter";

export default async function DataConverterPage({ locale }: ToolPageProps) {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyDataConverter
      locale={locale}
      messages={pickMessages(translate, dataConverterMessageKeys)}
    />
  );
}
