import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyVideoFrames } from "./lazy-video-frames";
import { videoFramesMessageKeys } from "./video-frames-messages";

export default async function VideoFramesPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyVideoFrames messages={pickMessages(translate, videoFramesMessageKeys)} />;
}
