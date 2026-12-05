import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyPlaceholderImage } from "./lazy-placeholder-image";
import { placeholderImageMessageKeys } from "./placeholder-image-messages";

export default async function PlaceholderImagePage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyPlaceholderImage messages={pickMessages(translate, placeholderImageMessageKeys)} />;
}
