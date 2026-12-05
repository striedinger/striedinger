import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { LazyMockDataGenerator } from "./lazy-mock-data-generator";
import { mockDataGeneratorMessageKeys } from "./mock-data-generator-messages";

export default async function MockDataGeneratorPage({ locale }: ToolPageProps) {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyMockDataGenerator
      locale={locale}
      messages={pickMessages(translate, mockDataGeneratorMessageKeys)}
    />
  );
}
