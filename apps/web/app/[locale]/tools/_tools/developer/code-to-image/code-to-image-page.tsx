import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { codeToImageMessageKeys } from "./code-to-image-messages";
import { LazyCodeToImage } from "./lazy-code-to-image";

export default async function CodeToImagePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyCodeToImage messages={pickMessages(translate, codeToImageMessageKeys)} />;
}
