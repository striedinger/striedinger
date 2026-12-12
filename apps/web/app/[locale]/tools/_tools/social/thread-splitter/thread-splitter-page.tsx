import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSocialToolsTranslator } from "../../../../../../messages/tools/social/get-translator";
import { LazyThreadSplitter } from "./lazy-thread-splitter";
import { threadSplitterMessageKeys } from "./thread-splitter-messages";

export default async function ThreadSplitterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSocialToolsTranslator(locale);
  return (
    <LazyThreadSplitter
      locale={locale}
      messages={pickMessages(translate, threadSplitterMessageKeys)}
    />
  );
}
