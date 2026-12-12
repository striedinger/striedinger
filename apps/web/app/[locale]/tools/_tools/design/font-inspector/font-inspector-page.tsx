import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { fontInspectorMessageKeys } from "./font-inspector-messages";
import { LazyFontInspector } from "./lazy-font-inspector";

export default async function FontInspectorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyFontInspector messages={pickMessages(translate, fontInspectorMessageKeys)} />;
}
