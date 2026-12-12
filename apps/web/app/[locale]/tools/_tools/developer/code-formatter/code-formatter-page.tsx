import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { codeFormatterMessageKeys } from "./code-formatter-messages";
import { LazyCodeFormatter } from "./lazy-code-formatter";

export default async function CodeFormatterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyCodeFormatter messages={pickMessages(translate, codeFormatterMessageKeys)} />;
}
