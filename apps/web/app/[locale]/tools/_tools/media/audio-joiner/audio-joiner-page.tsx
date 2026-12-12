import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { audioJoinerMessageKeys } from "./audio-joiner-messages";
import { LazyAudioJoiner } from "./lazy-audio-joiner";

export default async function AudioJoinerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyAudioJoiner messages={pickMessages(translate, audioJoinerMessageKeys)} />;
}
