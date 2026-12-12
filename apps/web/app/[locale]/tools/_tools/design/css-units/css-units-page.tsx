import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { cssUnitsMessageKeys } from "./css-units-messages";
import { LazyCssUnitsTool } from "./lazy-css-units-tool";

export default async function CssUnitsPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyCssUnitsTool messages={pickMessages(translate, cssUnitsMessageKeys)} />;
}
