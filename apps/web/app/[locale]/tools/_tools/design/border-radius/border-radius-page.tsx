import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { borderRadiusMessageKeys } from "./border-radius-messages";
import { LazyBorderRadiusTool } from "./lazy-border-radius-tool";

export default async function BorderRadiusPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyBorderRadiusTool messages={pickMessages(translate, borderRadiusMessageKeys)} />;
}
