import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageResizeMessageKeys } from "./image-resize-messages";
import { LazyImageResize } from "./lazy-image-resize";

export default async function ImageResizePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageResize messages={pickMessages(translate, imageResizeMessageKeys)} />;
}
