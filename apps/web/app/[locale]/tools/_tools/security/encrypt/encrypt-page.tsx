import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSecurityToolsTranslator } from "../../../../../../messages/tools/security/get-translator";
import { encryptMessageKeys } from "./encrypt-messages";
import { LazyEncrypt } from "./lazy-encrypt";

export default async function EncryptPage({ locale }: ToolPageProps) {
  const translate = await getSecurityToolsTranslator(locale);
  return <LazyEncrypt locale={locale} messages={pickMessages(translate, encryptMessageKeys)} />;
}
