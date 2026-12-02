import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { faviconGeneratorMessageKeys } from "./favicon-generator-messages";
import { LazyFaviconGenerator } from "./lazy-favicon-generator";

export default async function FaviconGeneratorPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyFaviconGenerator messages={pickMessages(translate, faviconGeneratorMessageKeys)} />;
}
