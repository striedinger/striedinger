import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { LazyTypeScaleTool } from "./lazy-type-scale-tool";
import { typeScaleMessageKeys } from "./type-scale-messages";

export default async function TypeScalePage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyTypeScaleTool messages={pickMessages(translate, typeScaleMessageKeys)} />;
}
