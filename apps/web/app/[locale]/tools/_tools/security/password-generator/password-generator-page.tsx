import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSecurityToolsTranslator } from "../../../../../../messages/tools/security/get-translator";
import { LazyPasswordGenerator } from "./lazy-password-generator";
import { passwordGeneratorMessageKeys } from "./password-generator-messages";

export default async function PasswordGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSecurityToolsTranslator(locale);
  return (
    <LazyPasswordGenerator
      locale={locale}
      messages={pickMessages(translate, passwordGeneratorMessageKeys)}
    />
  );
}
