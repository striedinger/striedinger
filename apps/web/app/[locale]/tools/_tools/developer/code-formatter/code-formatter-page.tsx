import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { codeFormatterMessageKeys } from "./code-formatter-messages";
import { LazyCodeFormatter } from "./lazy-code-formatter";

export default async function CodeFormatterPage({ locale }: ToolPageProps) {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyCodeFormatter messages={pickMessages(translate, codeFormatterMessageKeys)} />;
}
