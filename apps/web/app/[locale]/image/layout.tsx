import type * as React from "react";
import type { ReactNode } from "react";

import { getImageTranslator } from "../../../messages/image/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default async function ImageLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const translate = await getImageTranslator(await getRequestLocale());

  return (
    <NativeToolLayout
      href="/image"
      tintClassName="[--ios-tint:#ff2d55] dark:[--ios-tint:#ff375f]"
      title={translate("Image Optimizer")}
      contentWidth="42rem"
    >
      {children}
    </NativeToolLayout>
  );
}
