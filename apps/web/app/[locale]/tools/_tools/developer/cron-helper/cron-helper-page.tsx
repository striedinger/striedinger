import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { cronHelperMessageKeys } from "./cron-helper-messages";
import { LazyCronHelper } from "./lazy-cron-helper";

export default async function CronHelperPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyCronHelper locale={locale} messages={pickMessages(translate, cronHelperMessageKeys)} />
  );
}
