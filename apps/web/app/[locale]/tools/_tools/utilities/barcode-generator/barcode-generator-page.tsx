import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getUtilitiesToolsTranslator } from "../../../../../../messages/tools/utilities/get-translator";
import { barcodeGeneratorMessageKeys } from "./barcode-generator-messages";
import { LazyBarcodeGenerator } from "./lazy-barcode-generator";

export default async function BarcodeGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getUtilitiesToolsTranslator(locale);
  return <LazyBarcodeGenerator messages={pickMessages(translate, barcodeGeneratorMessageKeys)} />;
}
