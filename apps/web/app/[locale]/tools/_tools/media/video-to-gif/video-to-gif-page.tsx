import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyVideoToGif } from "./lazy-video-to-gif";
import { videoToGifMessageKeys } from "./video-to-gif-messages";

export default async function VideoToGifPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyVideoToGif messages={pickMessages(translate, videoToGifMessageKeys)} />;
}
