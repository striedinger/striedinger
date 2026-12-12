import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { audioEditorMessageKeys } from "./audio-editor-messages";
import { LazyAudioEditor } from "./lazy-audio-editor";

export default async function AudioEditorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyAudioEditor messages={pickMessages(translate, audioEditorMessageKeys)} />;
}
