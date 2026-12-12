import type * as React from "react";
import type { ReactNode } from "react";

import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default function JsonLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): React.JSX.Element {
  return (
    <NativeToolLayout
      href="/json"
      tintClassName="[--ios-tint:#007aff] dark:[--ios-tint:#0a84ff]"
      title="JSON"
      contentWidth="64rem"
    >
      {children}
    </NativeToolLayout>
  );
}
