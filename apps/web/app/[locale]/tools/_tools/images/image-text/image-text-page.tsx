import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageTextMessageKeys } from "./image-text-messages";
import { LazyImageText } from "./lazy-image-text";

export default async function ImageTextPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageText messages={pickMessages(translate, imageTextMessageKeys)} />;
}
