import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { gifMakerMessageKeys } from "./gif-maker-messages";
import { LazyGifMaker } from "./lazy-gif-maker";

export default async function GifMakerPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyGifMaker messages={pickMessages(translate, gifMakerMessageKeys)} />;
}
