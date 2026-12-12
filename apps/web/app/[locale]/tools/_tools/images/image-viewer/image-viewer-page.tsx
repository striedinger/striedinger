import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageViewerMessageKeys } from "./image-viewer-messages";
import { LazyImageViewer } from "./lazy-image-viewer";

export default async function ImageViewerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyImageViewer locale={locale} messages={pickMessages(translate, imageViewerMessageKeys)} />
  );
}
