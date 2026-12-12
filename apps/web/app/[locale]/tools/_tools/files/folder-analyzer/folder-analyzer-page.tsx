import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getFilesToolsTranslator } from "../../../../../../messages/tools/files/get-translator";
import { folderAnalyzerMessageKeys } from "./folder-analyzer-messages";
import { LazyFolderAnalyzer } from "./lazy-folder-analyzer";

export default async function FolderAnalyzerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getFilesToolsTranslator(locale);
  return (
    <LazyFolderAnalyzer
      locale={locale}
      messages={pickMessages(translate, folderAnalyzerMessageKeys)}
    />
  );
}
