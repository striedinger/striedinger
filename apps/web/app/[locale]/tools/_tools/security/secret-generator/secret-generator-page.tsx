import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSecurityToolsTranslator } from "../../../../../../messages/tools/security/get-translator";
import { LazySecretGenerator } from "./lazy-secret-generator";
import { secretGeneratorMessageKeys } from "./secret-generator-messages";

export default async function SecretGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSecurityToolsTranslator(locale);
  return (
    <LazySecretGenerator
      locale={locale}
      messages={pickMessages(translate, secretGeneratorMessageKeys)}
    />
  );
}
