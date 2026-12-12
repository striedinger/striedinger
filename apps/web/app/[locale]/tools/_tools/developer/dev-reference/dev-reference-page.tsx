import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { devReferenceMessageKeys } from "./dev-reference-messages";
import { LazyDevReference } from "./lazy-dev-reference";

export default async function DevReferencePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyDevReference messages={pickMessages(translate, devReferenceMessageKeys)} />;
}
