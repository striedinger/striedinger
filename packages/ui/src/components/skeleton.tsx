import type { ReadonlyValue } from "@workspace/ui/lib/utils";
import type * as React from "react";
import type { ComponentPropsWithRef } from "react";

import { cn } from "@workspace/ui/lib/utils";

type SkeletonProps = ComponentPropsWithRef<"div">;

function Skeleton<InputProps extends SkeletonProps>(
  input: ReadonlyValue<InputProps>,
): React.JSX.Element {
  const { className, ...props }: SkeletonProps = input;
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-lg bg-muted/70 motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
