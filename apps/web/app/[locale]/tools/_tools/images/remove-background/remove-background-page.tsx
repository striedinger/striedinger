import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyRemoveBackground } from "./lazy-remove-background";
import { removeBackgroundMessageKeys } from "./remove-background-messages";

export default async function RemoveBackgroundPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyRemoveBackground messages={pickMessages(translate, removeBackgroundMessageKeys)} />;
}
