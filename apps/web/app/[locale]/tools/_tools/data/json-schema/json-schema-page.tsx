import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonSchemaMessageKeys } from "./json-schema-messages";
import { LazyJsonSchemaTool } from "./lazy-json-schema-tool";

export default async function JsonSchemaPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyJsonSchemaTool locale={locale} messages={pickMessages(translate, jsonSchemaMessageKeys)} />
  );
}
