import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageTransformMessageKeys } from "./image-transform-messages";
import { LazyImageTransform } from "./lazy-image-transform";

export default async function ImageTransformPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageTransform messages={pickMessages(translate, imageTransformMessageKeys)} />;
}
