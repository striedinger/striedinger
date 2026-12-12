import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyTimestampConverter } from "./lazy-timestamp-converter";
import { timestampConverterMessageKeys } from "./timestamp-converter-messages";

export default async function TimestampConverterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyTimestampConverter
      locale={locale}
      messages={pickMessages(translate, timestampConverterMessageKeys)}
    />
  );
}
