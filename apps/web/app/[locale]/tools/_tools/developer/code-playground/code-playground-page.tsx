import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { codePlaygroundMessageKeys } from "./code-playground-messages";
import { LazyCodePlayground } from "./lazy-code-playground";

export default async function CodePlaygroundPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyCodePlayground messages={pickMessages(translate, codePlaygroundMessageKeys)} />;
}
