import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSocialToolsTranslator } from "../../../../../../messages/tools/social/get-translator";
import { captionFormatterMessageKeys } from "./caption-formatter-messages";
import { LazyCaptionFormatter } from "./lazy-caption-formatter";

export default async function CaptionFormatterPage({ locale }: ToolPageProps) {
  const translate = await getSocialToolsTranslator(locale);
  return <LazyCaptionFormatter messages={pickMessages(translate, captionFormatterMessageKeys)} />;
}
