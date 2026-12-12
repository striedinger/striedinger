import type * as React from "react";
import type { ComponentPropsWithRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ReadonlyValue } from "../../lib/values";

export function ToolPreviewSurface<InputProps extends ComponentPropsWithRef<"div">>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { className, ...props }: ComponentPropsWithRef<"div"> = input;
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
