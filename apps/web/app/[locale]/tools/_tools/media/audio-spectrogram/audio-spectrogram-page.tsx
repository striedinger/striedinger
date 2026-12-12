import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { audioSpectrogramMessageKeys } from "./audio-spectrogram-messages";
import { LazyAudioSpectrogram } from "./lazy-audio-spectrogram";

export default async function AudioSpectrogramPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyAudioSpectrogram messages={pickMessages(translate, audioSpectrogramMessageKeys)} />;
}
