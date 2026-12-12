import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { csvStudioMessageKeys } from "./csv-studio-messages";
import { LazyCsvStudio } from "./lazy-csv-studio";

export default async function CsvStudioPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return <LazyCsvStudio locale={locale} messages={pickMessages(translate, csvStudioMessageKeys)} />;
}
