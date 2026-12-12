import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageCompareMessageKeys } from "./image-compare-messages";
import { LazyImageCompare } from "./lazy-image-compare";

export default async function ImageComparePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyImageCompare locale={locale} messages={pickMessages(translate, imageCompareMessageKeys)} />
  );
}
