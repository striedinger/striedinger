import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { fontPairingMessageKeys } from "./font-pairing-messages";
import { LazyFontPairingTool } from "./lazy-font-pairing-tool";

export default async function FontPairingPage({ locale }: ToolPageProps) {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyFontPairingTool messages={pickMessages(translate, fontPairingMessageKeys)} />;
}
