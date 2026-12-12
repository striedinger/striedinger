import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { aspectRatioMessageKeys } from "./aspect-ratio-messages";
import { LazyAspectRatioTool } from "./lazy-aspect-ratio-tool";

export default async function AspectRatioPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyAspectRatioTool messages={pickMessages(translate, aspectRatioMessageKeys)} />;
}
