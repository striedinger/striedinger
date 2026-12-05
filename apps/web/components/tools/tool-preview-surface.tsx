import type { ComponentPropsWithRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

/**
 * The inset card a tool previews an image or canvas on, with a checkerboard that shows
 * through transparent pixels.
 */
export function ToolPreviewSurface({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden rounded-ios-xl bg-ios-grouped-cell bg-[conic-gradient(var(--ios-tertiary-fill)_25%,transparent_0_50%,var(--ios-tertiary-fill)_0_75%,transparent_0)] bg-size-[16px_16px] p-3",
        className,
      )}
      {...props}
    />
  );
}
