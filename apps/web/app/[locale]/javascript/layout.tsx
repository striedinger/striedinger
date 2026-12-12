import type * as React from "react";
import type { ReactNode } from "react";

import { getJavaScriptTranslator } from "../../../messages/javascript/get-translator";
import { getRequestLocale } from "../../get-request-locale";
import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default async function JavascriptLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): Promise<React.JSX.Element> {
  const translate = await getJavaScriptTranslator(await getRequestLocale());

  return (
    <NativeToolLayout
      href="/javascript"
      tintClassName="[--ios-tint:#e07a00] dark:[--ios-tint:#ff9f0a]"
      title={translate("Browser Info")}
    >
      {children}
    </NativeToolLayout>
  );
}
