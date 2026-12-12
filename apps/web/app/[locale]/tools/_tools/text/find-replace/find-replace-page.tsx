import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { findReplaceMessageKeys } from "./find-replace-messages";
import { LazyFindReplace } from "./lazy-find-replace";

export default async function FindReplacePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyFindReplace locale={locale} messages={pickMessages(translate, findReplaceMessageKeys)} />
  );
}
