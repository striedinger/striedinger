import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { idGeneratorMessageKeys } from "./id-generator-messages";
import { LazyIdGenerator } from "./lazy-id-generator";

export default async function IdGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return (
    <LazyIdGenerator locale={locale} messages={pickMessages(translate, idGeneratorMessageKeys)} />
  );
}
