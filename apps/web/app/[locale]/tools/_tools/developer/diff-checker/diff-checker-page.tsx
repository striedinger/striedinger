import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { diffCheckerMessageKeys } from "./diff-checker-messages";
import { LazyDiffChecker } from "./lazy-diff-checker";

export default async function DiffCheckerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyDiffChecker messages={pickMessages(translate, diffCheckerMessageKeys)} />;
}
