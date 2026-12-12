import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { jwtMessageKeys } from "./jwt-messages";
import { LazyJwtTool } from "./lazy-jwt-tool";

export default async function JwtPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyJwtTool locale={locale} messages={pickMessages(translate, jwtMessageKeys)} />;
}
