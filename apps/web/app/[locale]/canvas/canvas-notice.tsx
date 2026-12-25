import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

interface CanvasNoticeProps {
  readonly children: ReactNode;
}

export function CanvasNotice<InputProps extends CanvasNoticeProps>({
  children,
}: Readonly<InputProps>): React.JSX.Element {
  return (
    <output
      className={cn(
        "rounded-full px-4 py-2 text-ios-footnote font-medium text-ios-label",
        iosGlassClassName,
      )}
    >
      {children}
    </output>
  );
}
