import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDesignToolsTranslator } from "../../../../../../messages/tools/design/get-translator";
import { gradientGeneratorMessageKeys } from "./gradient-generator-messages";
import { LazyGradientGenerator } from "./lazy-gradient-generator";

export default async function GradientGeneratorPage({ locale }: ToolPageProps) {
  const translate = await getDesignToolsTranslator(locale);
  return <LazyGradientGenerator messages={pickMessages(translate, gradientGeneratorMessageKeys)} />;
}
