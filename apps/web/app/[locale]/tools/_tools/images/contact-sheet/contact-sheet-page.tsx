import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { contactSheetMessageKeys } from "./contact-sheet-messages";
import { LazyContactSheet } from "./lazy-contact-sheet";

export default async function ContactSheetPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyContactSheet messages={pickMessages(translate, contactSheetMessageKeys)} />;
}
