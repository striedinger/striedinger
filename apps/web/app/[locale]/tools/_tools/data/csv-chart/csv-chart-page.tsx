import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { csvChartMessageKeys } from "./csv-chart-messages";
import { LazyCsvChart } from "./lazy-csv-chart";

export default async function CsvChartPage({ locale }: ToolPageProps) {
  const translate = await getDataToolsTranslator(locale);
  return <LazyCsvChart locale={locale} messages={pickMessages(translate, csvChartMessageKeys)} />;
}
