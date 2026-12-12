import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSecurityToolsTranslator } from "../../../../../../messages/tools/security/get-translator";
import { LazyTotpGenerator } from "./lazy-totp-generator";
import { totpGeneratorMessageKeys } from "./totp-generator-messages";

export default async function TotpGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSecurityToolsTranslator(locale);
  return (
    <LazyTotpGenerator
      locale={locale}
      messages={pickMessages(translate, totpGeneratorMessageKeys)}
    />
  );
}
