import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageResizeMessageKeys } from "./image-resize-messages";
import { LazyImageResize } from "./lazy-image-resize";

export default async function ImageResizePage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageResize messages={pickMessages(translate, imageResizeMessageKeys)} />;
}
