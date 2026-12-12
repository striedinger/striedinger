import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyRegexTester } from "./lazy-regex-tester";
import { regexTesterMessageKeys } from "./regex-tester-messages";

export default async function RegexTesterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyRegexTester messages={pickMessages(translate, regexTesterMessageKeys)} />;
}
