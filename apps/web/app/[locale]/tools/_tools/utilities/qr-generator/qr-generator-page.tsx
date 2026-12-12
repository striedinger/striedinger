import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyQrGenerator } from "./lazy-qr-generator";
import { qrGeneratorMessageKeys } from "./qr-generator-messages";

export default async function QrGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return <LazyQrGenerator messages={pickMessages(translate, qrGeneratorMessageKeys)} />;
}
