import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getFilesToolsTranslator } from "../../../../../../messages/tools/files/get-translator";
import { duplicateFilesMessageKeys } from "./duplicate-files-messages";
import { LazyDuplicateFiles } from "./lazy-duplicate-files";

export default async function DuplicateFilesPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getFilesToolsTranslator(locale);
  return (
    <LazyDuplicateFiles
      locale={locale}
      messages={pickMessages(translate, duplicateFilesMessageKeys)}
    />
  );
}
