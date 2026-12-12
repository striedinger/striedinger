import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyRecorder } from "./lazy-recorder";
import { recorderMessageKeys } from "./recorder-messages";

export default async function RecorderPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyRecorder messages={pickMessages(translate, recorderMessageKeys)} />;
}
