import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyTimers } from "./lazy-timers";
import { timersMessageKeys } from "./timers-messages";

export default async function TimersPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return <LazyTimers locale={locale} messages={pickMessages(translate, timersMessageKeys)} />;
}
