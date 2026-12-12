import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyUnicodeInspector } from "./lazy-unicode-inspector";
import { unicodeInspectorMessageKeys } from "./unicode-inspector-messages";

export default async function UnicodeInspectorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyUnicodeInspector
      locale={locale}
      messages={pickMessages(translate, unicodeInspectorMessageKeys)}
    />
  );
}
