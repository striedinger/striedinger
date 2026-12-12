import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { LazyPaletteGenerator } from "./lazy-palette-generator";
import { paletteGeneratorMessageKeys } from "./palette-generator-messages";

export default async function PaletteGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyPaletteGenerator messages={pickMessages(translate, paletteGeneratorMessageKeys)} />;
}
