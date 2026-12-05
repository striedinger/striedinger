import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyVideoConverter } from "./lazy-video-converter";
import { videoConverterMessageKeys } from "./video-converter-messages";

export default async function VideoConverterPage({ locale }: ToolPageProps) {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyVideoConverter messages={pickMessages(translate, videoConverterMessageKeys)} />;
}
