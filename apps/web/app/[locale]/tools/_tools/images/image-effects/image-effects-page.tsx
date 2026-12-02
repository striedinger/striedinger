import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageEffectsMessageKeys } from "./image-effects-messages";
import { LazyImageEffects } from "./lazy-image-effects";

export default async function ImageEffectsPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageEffects messages={pickMessages(translate, imageEffectsMessageKeys)} />;
}
