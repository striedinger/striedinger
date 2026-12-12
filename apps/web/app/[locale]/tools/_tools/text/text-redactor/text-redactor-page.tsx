import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyTextRedactor } from "./lazy-text-redactor";
import { textRedactorMessageKeys } from "./text-redactor-messages";

export default async function TextRedactorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyTextRedactor locale={locale} messages={pickMessages(translate, textRedactorMessageKeys)} />
  );
}
