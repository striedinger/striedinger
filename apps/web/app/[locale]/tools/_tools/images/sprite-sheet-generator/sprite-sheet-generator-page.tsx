import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazySpriteSheetGenerator } from "./lazy-sprite-sheet-generator";
import { spriteSheetMessageKeys } from "./sprite-sheet-generator-messages";

export default async function SpriteSheetGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazySpriteSheetGenerator messages={pickMessages(translate, spriteSheetMessageKeys)} />;
}
