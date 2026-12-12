import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { audioInspectorMessageKeys } from "./audio-inspector-messages";
import { LazyAudioInspector } from "./lazy-audio-inspector";

export default async function AudioInspectorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyAudioInspector messages={pickMessages(translate, audioInspectorMessageKeys)} />;
}
