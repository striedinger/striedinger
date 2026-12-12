import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageToAsciiMessageKeys } from "./image-to-ascii-messages";
import { LazyImageToAscii } from "./lazy-image-to-ascii";

export default async function ImageToAsciiPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageToAscii messages={pickMessages(translate, imageToAsciiMessageKeys)} />;
}
