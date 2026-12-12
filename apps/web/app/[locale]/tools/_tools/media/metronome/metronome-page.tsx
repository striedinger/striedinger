import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyMetronome } from "./lazy-metronome";
import { metronomeMessageKeys } from "./metronome-messages";

export default async function MetronomePage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyMetronome messages={pickMessages(translate, metronomeMessageKeys)} />;
}
