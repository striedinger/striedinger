import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { fancyTextMessageKeys } from "./fancy-text-messages";
import { LazyFancyText } from "./lazy-fancy-text";

export default async function FancyTextPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return <LazyFancyText messages={pickMessages(translate, fancyTextMessageKeys)} />;
}
