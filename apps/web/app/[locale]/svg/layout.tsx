import type * as React from "react";
import type { ReactNode } from "react";

import { getSvgTranslator } from "../../../messages/svg/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default async function SvgLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const translate = await getSvgTranslator(await getRequestLocale());

  return (
    <NativeToolLayout
      href="/svg"
      tintClassName="[--ios-tint:#af52de] dark:[--ios-tint:#bf5af2]"
      title={translate("SVG Editor")}
      contentWidth="64rem"
    >
      {children}
    </NativeToolLayout>
  );
}
