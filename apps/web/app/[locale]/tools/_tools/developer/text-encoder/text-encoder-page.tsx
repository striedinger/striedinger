import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { LazyTextEncoderTool } from "./lazy-text-encoder";
import { textEncoderMessageKeys } from "./text-encoder-messages";

export default async function TextEncoderPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyTextEncoderTool messages={pickMessages(translate, textEncoderMessageKeys)} />;
}
