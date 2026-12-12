import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSocialToolsTranslator } from "../../../../../../messages/tools/social/get-translator";
import { LazySocialCharacterCounter } from "./lazy-social-character-counter";
import { socialCharacterCounterMessageKeys } from "./social-character-counter-messages";

export default async function SocialCharacterCounterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSocialToolsTranslator(locale);
  return (
    <LazySocialCharacterCounter
      locale={locale}
      messages={pickMessages(translate, socialCharacterCounterMessageKeys)}
    />
  );
}
