import type { ReactNode } from "react";

import { NativeToolLayout, nativeToolViewport } from "../native-tool-layout";

export const viewport = nativeToolViewport;

export default function JsonLayout({ children }: Readonly<{ children: ReactNode }>) {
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
