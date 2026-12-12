import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { clampGeneratorMessageKeys } from "./clamp-generator-messages";
import { LazyClampGenerator } from "./lazy-clamp-generator";

export default async function ClampGeneratorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyClampGenerator messages={pickMessages(translate, clampGeneratorMessageKeys)} />;
}
