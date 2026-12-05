import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageRedactMessageKeys } from "./image-redact-messages";
import { LazyImageRedact } from "./lazy-image-redact";

export default async function ImageRedactPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageRedact messages={pickMessages(translate, imageRedactMessageKeys)} />;
}
