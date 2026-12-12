import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyWhitespaceVisualizer } from "./lazy-whitespace-visualizer";
import { whitespaceVisualizerMessageKeys } from "./whitespace-visualizer-messages";

export default async function WhitespaceVisualizerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyWhitespaceVisualizer
      locale={locale}
      messages={pickMessages(translate, whitespaceVisualizerMessageKeys)}
    />
  );
}
