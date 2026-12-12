import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyWorldClock } from "./lazy-world-clock";
import { worldClockMessageKeys } from "./world-clock-messages";

export default async function WorldClockPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return (
    <LazyWorldClock locale={locale} messages={pickMessages(translate, worldClockMessageKeys)} />
  );
}
