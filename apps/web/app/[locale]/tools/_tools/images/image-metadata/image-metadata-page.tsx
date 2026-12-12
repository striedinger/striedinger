import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageMetadataMessageKeys } from "./image-metadata-messages";
import { LazyImageMetadataViewer } from "./lazy-image-metadata-viewer";

export default async function ImageMetadataPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyImageMetadataViewer
      locale={locale}
      messages={pickMessages(translate, imageMetadataMessageKeys)}
    />
  );
}
