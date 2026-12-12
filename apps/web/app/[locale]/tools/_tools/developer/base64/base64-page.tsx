import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { base64MessageKeys } from "./base64-messages";
import { LazyBase64Tool } from "./lazy-base64-tool";

export default async function Base64Page({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyBase64Tool messages={pickMessages(translate, base64MessageKeys)} />;
}
