import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageSplitMessageKeys } from "./image-split-messages";
import { LazyImageSplit } from "./lazy-image-split";

export default async function ImageSplitPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageSplit messages={pickMessages(translate, imageSplitMessageKeys)} />;
}
