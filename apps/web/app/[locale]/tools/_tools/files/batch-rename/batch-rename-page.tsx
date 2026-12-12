import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getFilesToolsTranslator } from "../../../../../../messages/tools/files/get-translator";
import { batchRenameMessageKeys } from "./batch-rename-messages";
import { LazyBatchRename } from "./lazy-batch-rename";

export default async function BatchRenamePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getFilesToolsTranslator(locale);
  return <LazyBatchRename messages={pickMessages(translate, batchRenameMessageKeys)} />;
}
