import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonSchemaMessageKeys } from "./json-schema-messages";
import { LazyJsonSchemaTool } from "./lazy-json-schema-tool";

export default async function JsonSchemaPage({ locale }: ToolPageProps) {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyJsonSchemaTool locale={locale} messages={pickMessages(translate, jsonSchemaMessageKeys)} />
  );
}
