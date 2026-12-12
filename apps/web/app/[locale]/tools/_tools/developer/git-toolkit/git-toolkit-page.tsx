import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { gitToolkitMessageKeys } from "./git-toolkit-messages";
import { LazyGitToolkit } from "./lazy-git-toolkit";

export default async function GitToolkitPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyGitToolkit messages={pickMessages(translate, gitToolkitMessageKeys)} />;
}
