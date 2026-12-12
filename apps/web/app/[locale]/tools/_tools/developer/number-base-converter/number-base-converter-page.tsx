import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyNumberBaseConverter } from "./lazy-number-base-converter";
import { numberBaseConverterMessageKeys } from "./number-base-converter-messages";

export default async function NumberBaseConverterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyNumberBaseConverter messages={pickMessages(translate, numberBaseConverterMessageKeys)} />
  );
}
