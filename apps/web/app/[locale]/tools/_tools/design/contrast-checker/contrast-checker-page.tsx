import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { contrastCheckerMessageKeys } from "./contrast-checker-messages";
import { LazyContrastChecker } from "./lazy-contrast-checker";

export default async function ContrastCheckerPage({ locale }: ToolPageProps) {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyContrastChecker messages={pickMessages(translate, contrastCheckerMessageKeys)} />;
}
