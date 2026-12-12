import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { backgroundGeneratorMessageKeys } from "./background-generator-messages";
import { LazyBackgroundGenerator } from "./lazy-background-generator";

export default async function BackgroundGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyBackgroundGenerator messages={pickMessages(translate, backgroundGeneratorMessageKeys)} />
  );
}
