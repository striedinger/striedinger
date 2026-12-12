import type * as React from "react";
import type { ReactNode } from "react";

import { getVideoTranslator } from "../../../messages/video/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default async function VideoLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const translate = await getVideoTranslator(await getRequestLocale());

  return (
    <NativeToolLayout
      href="/video"
      tintClassName="[--ios-tint:#ff9f0a] dark:[--ios-tint:#ffb340]"
      title={translate("Video Editor")}
      contentWidth="64rem"
    >
      {children}
    </NativeToolLayout>
  );
}
