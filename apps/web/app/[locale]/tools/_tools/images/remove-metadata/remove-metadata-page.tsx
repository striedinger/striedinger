import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyRemoveMetadata } from "./lazy-remove-metadata";
import { removeMetadataMessageKeys } from "./remove-metadata-messages";

export default async function RemoveMetadataPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyRemoveMetadata messages={pickMessages(translate, removeMetadataMessageKeys)} />;
}
