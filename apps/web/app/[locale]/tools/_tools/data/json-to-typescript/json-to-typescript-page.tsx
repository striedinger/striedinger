import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonToTypeScriptMessageKeys } from "./json-to-typescript-messages";
import { LazyJsonToTypeScript } from "./lazy-json-to-typescript";

export default async function JsonToTypeScriptPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyJsonToTypeScript
      locale={locale}
      messages={pickMessages(translate, jsonToTypeScriptMessageKeys)}
    />
  );
}
