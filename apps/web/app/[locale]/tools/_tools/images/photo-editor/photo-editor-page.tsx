import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { LazyPhotoEditor } from "./lazy-photo-editor";
import { photoEditorMessageKeys } from "./photo-editor-messages";

export default async function PhotoEditorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getImagesToolsTranslator(locale);
  return <LazyPhotoEditor messages={pickMessages(translate, photoEditorMessageKeys)} />;
}
