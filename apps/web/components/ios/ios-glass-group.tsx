import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { hasText } from "../../lib/values";
import { iosGlassClassName } from "./ios-glass";

interface IosGlassGroupProps {
  readonly children: ReactNode;
  readonly className?: string | undefined;
  readonly label?: string;
}

export function IosGlassGroup<Props extends IosGlassGroupProps>({
  children,
  className,
  label,
}: Readonly<Props>): React.JSX.Element {
  return (
    <div
      role={hasText(label) ? "group" : undefined}
      aria-label={label}
      className={cn(
        "flex h-11 shrink-0 items-center rounded-full px-0.5",
        iosGlassClassName,
        className,
      )}
    >
      {children}
    </div>
  );
}
