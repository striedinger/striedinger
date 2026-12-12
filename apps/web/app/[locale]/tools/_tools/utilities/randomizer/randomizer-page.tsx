import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyRandomizer } from "./lazy-randomizer";
import { randomizerMessageKeys } from "./randomizer-messages";

export default async function RandomizerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return (
    <LazyRandomizer locale={locale} messages={pickMessages(translate, randomizerMessageKeys)} />
  );
}
