import type * as React from "react";
import type { ReactNode } from "react";

import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default function ChatLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): React.JSX.Element {
  return (
    <NativeToolLayout href="/chat" tintClassName="[--ios-tint:#34c759] dark:[--ios-tint:#30d158]">
      {children}
    </NativeToolLayout>
  );
}
