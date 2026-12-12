import type * as React from "react";
import type { ReactNode } from "react";

import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default function OgLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): React.JSX.Element {
  return (
    <NativeToolLayout
      href="/og"
      tintClassName="[--ios-tint:#5856d6] dark:[--ios-tint:#5e5ce6]"
      title="Open Graph"
      contentWidth="42rem"
    >
      {children}
    </NativeToolLayout>
  );
}
