import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSocialToolsTranslator } from "../../../../../../messages/tools/social/get-translator";
import { LazySocialImageMaker } from "./lazy-social-image-maker";
import { socialImageMakerMessageKeys } from "./social-image-maker-messages";

export default async function SocialImageMakerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSocialToolsTranslator(locale);
  return <LazySocialImageMaker messages={pickMessages(translate, socialImageMakerMessageKeys)} />;
}
