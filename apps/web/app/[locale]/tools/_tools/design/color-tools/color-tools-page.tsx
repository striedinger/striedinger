import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { colorToolsMessageKeys } from "./color-tools-messages";
import { LazyColorTools } from "./lazy-color-tools";

export default async function ColorToolsPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyColorTools messages={pickMessages(translate, colorToolsMessageKeys)} />;
}
