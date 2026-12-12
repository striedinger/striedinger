import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { LazyShadowGenerator } from "./lazy-shadow-generator";
import { shadowGeneratorMessageKeys } from "./shadow-generator-messages";

export default async function ShadowGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyShadowGenerator messages={pickMessages(translate, shadowGeneratorMessageKeys)} />;
}
