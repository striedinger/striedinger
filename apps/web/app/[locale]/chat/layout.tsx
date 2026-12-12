import type { ReactNode } from "react";

import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default function ChatLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <NativeToolLayout href="/chat" tintClassName="[--ios-tint:#34c759] dark:[--ios-tint:#30d158]">
      {children}
    </NativeToolLayout>
  );
}
