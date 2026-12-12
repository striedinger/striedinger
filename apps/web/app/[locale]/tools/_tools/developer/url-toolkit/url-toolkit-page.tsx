import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyUrlToolkit } from "./lazy-url-toolkit";
import { urlToolkitMessageKeys } from "./url-toolkit-messages";

export default async function UrlToolkitPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyUrlToolkit messages={pickMessages(translate, urlToolkitMessageKeys)} />;
}
