import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { httpRequestMessageKeys } from "./http-request-messages";
import { LazyHttpRequest } from "./lazy-http-request";

export default async function HttpRequestPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyHttpRequest locale={locale} messages={pickMessages(translate, httpRequestMessageKeys)} />
  );
}
