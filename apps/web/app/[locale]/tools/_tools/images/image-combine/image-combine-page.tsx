import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { imageCombineMessageKeys } from "./image-combine-messages";
import { LazyImageCombine } from "./lazy-image-combine";

export default async function ImageCombinePage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyImageCombine messages={pickMessages(translate, imageCombineMessageKeys)} />;
}
