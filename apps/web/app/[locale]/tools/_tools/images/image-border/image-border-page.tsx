import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageBorderMessageKeys } from "./image-border-messages";
import { LazyImageBorder } from "./lazy-image-border";

export default async function ImageBorderPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageBorder messages={pickMessages(translate, imageBorderMessageKeys)} />;
}
