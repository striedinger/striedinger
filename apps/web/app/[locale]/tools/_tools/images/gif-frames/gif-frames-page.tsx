import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { gifFramesMessageKeys } from "./gif-frames-messages";
import { LazyGifFrameExtractor } from "./lazy-gif-frame-extractor";

export default async function GifFramesPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyGifFrameExtractor messages={pickMessages(translate, gifFramesMessageKeys)} />;
}
