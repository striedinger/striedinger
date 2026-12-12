import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyUserAgentParser } from "./lazy-user-agent-parser";
import { userAgentParserMessageKeys } from "./user-agent-parser-messages";

export default async function UserAgentParserPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyUserAgentParser messages={pickMessages(translate, userAgentParserMessageKeys)} />;
}
