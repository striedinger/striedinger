import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getFilesToolsTranslator } from "../../../../../../messages/tools/files/get-translator";
import { LazyZipTool } from "./lazy-zip-tool";
import { zipToolMessageKeys } from "./zip-tool-messages";

export default async function ZipToolPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getFilesToolsTranslator(locale);
  return <LazyZipTool locale={locale} messages={pickMessages(translate, zipToolMessageKeys)} />;
}
