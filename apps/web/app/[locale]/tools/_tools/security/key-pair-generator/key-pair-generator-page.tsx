import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSecurityToolsTranslator } from "../../../../../../messages/tools/security/get-translator";
import { keyPairGeneratorMessageKeys } from "./key-pair-generator-messages";
import { LazyKeyPairGenerator } from "./lazy-key-pair-generator";

export default async function KeyPairGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSecurityToolsTranslator(locale);
  return <LazyKeyPairGenerator messages={pickMessages(translate, keyPairGeneratorMessageKeys)} />;
}
