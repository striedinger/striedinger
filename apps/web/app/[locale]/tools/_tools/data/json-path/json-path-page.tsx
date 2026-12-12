import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonPathMessageKeys } from "./json-path-messages";
import { LazyJsonPathTester } from "./lazy-json-path-tester";

export default async function JsonPathPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyJsonPathTester locale={locale} messages={pickMessages(translate, jsonPathMessageKeys)} />
  );
}
