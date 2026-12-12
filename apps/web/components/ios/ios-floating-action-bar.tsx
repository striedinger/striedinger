import type { ComponentPropsWithRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosBottomScrollEdgeClassName } from "./ios-scroll-edge";

export function IosFloatingActionBar({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pt-8 pb-safe-min-3.5",
        iosBottomScrollEdgeClassName,
        className,
      )}
      {...props}
    />
  );
}
