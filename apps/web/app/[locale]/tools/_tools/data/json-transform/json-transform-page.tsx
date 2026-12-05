import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { jsonTransformMessageKeys } from "./json-transform-messages";
import { LazyJsonTransform } from "./lazy-json-transform";

export default async function JsonTransformPage({ locale }: ToolPageProps) {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyJsonTransform
      locale={locale}
      messages={pickMessages(translate, jsonTransformMessageKeys)}
    />
  );
}
