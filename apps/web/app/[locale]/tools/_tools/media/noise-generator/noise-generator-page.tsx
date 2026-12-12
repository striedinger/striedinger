import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getMediaToolsTranslator } from "../../../../../../messages/tools/media/get-translator";
import { LazyNoiseGenerator } from "./lazy-noise-generator";
import { noiseGeneratorMessageKeys } from "./noise-generator-messages";

export default async function NoiseGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getMediaToolsTranslator(locale);
  return <LazyNoiseGenerator messages={pickMessages(translate, noiseGeneratorMessageKeys)} />;
}
