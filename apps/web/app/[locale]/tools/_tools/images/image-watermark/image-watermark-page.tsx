import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageWatermarkMessageKeys } from "./image-watermark-messages";
import { LazyImageWatermark } from "./lazy-image-watermark";

export default async function ImageWatermarkPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageWatermark messages={pickMessages(translate, imageWatermarkMessageKeys)} />;
}
