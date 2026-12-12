import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyToneGenerator } from "./lazy-tone-generator";
import { toneGeneratorMessageKeys } from "./tone-generator-messages";

export default async function ToneGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyToneGenerator messages={pickMessages(translate, toneGeneratorMessageKeys)} />;
}
