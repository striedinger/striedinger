import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getFilesToolsTranslator } from "../../../../../../messages/tools/files/get-translator";
import { fileInspectorMessageKeys } from "./file-inspector-messages";
import { LazyFileInspector } from "./lazy-file-inspector";

export default async function FileInspectorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getFilesToolsTranslator(locale);
  return (
    <LazyFileInspector
      locale={locale}
      messages={pickMessages(translate, fileInspectorMessageKeys)}
    />
  );
}
