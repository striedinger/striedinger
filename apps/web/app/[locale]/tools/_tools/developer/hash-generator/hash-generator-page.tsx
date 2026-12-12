import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { hashGeneratorMessageKeys } from "./hash-generator-messages";
import { LazyHashGenerator } from "./lazy-hash-generator";

export default async function HashGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyHashGenerator messages={pickMessages(translate, hashGeneratorMessageKeys)} />;
}
