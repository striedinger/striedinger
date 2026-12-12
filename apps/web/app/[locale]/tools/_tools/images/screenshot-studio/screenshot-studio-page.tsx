import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyScreenshotStudio } from "./lazy-screenshot-studio";
import { screenshotStudioMessageKeys } from "./screenshot-studio-messages";

export default async function ScreenshotStudioPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyScreenshotStudio messages={pickMessages(translate, screenshotStudioMessageKeys)} />;
}
