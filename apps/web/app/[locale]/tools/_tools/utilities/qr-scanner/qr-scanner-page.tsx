import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { LazyQrScanner } from "./lazy-qr-scanner";
import { qrScannerMessageKeys } from "./qr-scanner-messages";

export default async function QrScannerPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return <LazyQrScanner messages={pickMessages(translate, qrScannerMessageKeys)} />;
}
