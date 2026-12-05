import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageToAsciiMessageKeys } from "./image-to-ascii-messages";
import { LazyImageToAscii } from "./lazy-image-to-ascii";

export default async function ImageToAsciiPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageToAscii messages={pickMessages(translate, imageToAsciiMessageKeys)} />;
}
