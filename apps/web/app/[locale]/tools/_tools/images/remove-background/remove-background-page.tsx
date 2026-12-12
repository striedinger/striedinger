import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyRemoveBackground } from "./lazy-remove-background";
import { removeBackgroundMessageKeys } from "./remove-background-messages";

export default async function RemoveBackgroundPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyRemoveBackground messages={pickMessages(translate, removeBackgroundMessageKeys)} />;
}
