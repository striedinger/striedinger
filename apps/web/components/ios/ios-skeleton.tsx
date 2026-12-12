import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface IosSkeletonProps {
  readonly className?: string;
}

export function IosSkeleton({ className }: IosSkeletonProps): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block animate-shimmer rounded-lg bg-ios-tertiary-fill bg-[linear-gradient(100deg,transparent_20%,color-mix(in_oklab,var(--ios-label)_6%,transparent)_50%,transparent_80%)] bg-size-[200%_100%] motion-reduce:animate-none",
        className,
      )}
    />
  );
}
