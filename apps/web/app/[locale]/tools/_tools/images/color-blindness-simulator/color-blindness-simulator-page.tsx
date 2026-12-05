import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { colorBlindnessMessageKeys } from "./color-blindness-simulator-messages";
import { LazyColorBlindnessSimulator } from "./lazy-color-blindness-simulator";

export default async function ColorBlindnessSimulatorPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyColorBlindnessSimulator messages={pickMessages(translate, colorBlindnessMessageKeys)} />
  );
}
