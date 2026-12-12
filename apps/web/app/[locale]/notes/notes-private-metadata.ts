import type { Metadata } from "next";

import { createPageMetadata } from "../../../lib/seo";
import { getNotesTranslator } from "../../../messages/notes/get-translator";
import { getRequestLocale } from "../../get-request-locale";

export async function createPrivateNotesMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  const translate = await getNotesTranslator(locale);
  return {
    ...createPageMetadata({
      title: translate("Notes"),
      description: translate(
        "Capture ideas with rich text, checklists, and photos. Your notes stay on this device.",
      ),
      locale,
      path: "/notes",
    }),
    robots: { index: false, follow: false },
  };
}
