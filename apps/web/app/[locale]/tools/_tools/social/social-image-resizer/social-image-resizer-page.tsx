import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getSocialToolsTranslator } from "../../../../../../messages/tools/social/get-translator";
import { LazySocialImageResizer } from "./lazy-social-image-resizer";
import { socialImageResizerMessageKeys } from "./social-image-resizer-messages";

export default async function SocialImageResizerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getSocialToolsTranslator(locale);
  return (
    <LazySocialImageResizer messages={pickMessages(translate, socialImageResizerMessageKeys)} />
  );
}
