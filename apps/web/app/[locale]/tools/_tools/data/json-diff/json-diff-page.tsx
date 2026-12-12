import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonDiffMessageKeys } from "./json-diff-messages";
import { LazyJsonDiff } from "./lazy-json-diff";

export default async function JsonDiffPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return <LazyJsonDiff locale={locale} messages={pickMessages(translate, jsonDiffMessageKeys)} />;
}
