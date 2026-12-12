import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyLoremIpsum } from "./lazy-lorem-ipsum";
import { loremIpsumMessageKeys } from "./lorem-ipsum-messages";

export default async function LoremIpsumPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return <LazyLoremIpsum messages={pickMessages(translate, loremIpsumMessageKeys)} />;
}
