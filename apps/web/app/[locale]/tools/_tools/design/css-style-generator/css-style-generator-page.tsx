import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { cssStyleGeneratorMessageKeys } from "./css-style-generator-messages";
import { LazyCssStyleGenerator } from "./lazy-css-style-generator";

export default async function CssStyleGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyCssStyleGenerator messages={pickMessages(translate, cssStyleGeneratorMessageKeys)} />;
}
