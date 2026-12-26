import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

interface LayerToggleProps {
  readonly label: string;
  readonly isShown: boolean;
  readonly isDisabled: boolean;
  readonly children: React.ReactNode;
  readonly onToggle: () => void;
}

export const controlButtonClassName =
  "flex items-center justify-center text-ios-secondary-label outline-none hover:bg-ios-tertiary-fill hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 focus-visible:ring-inset disabled:opacity-40 [&_svg]:size-5";

export function LayerToggle<Props extends LayerToggleProps>({
  label,
  isShown,
  isDisabled,
  children,
  onToggle,
}: Readonly<Props>): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isShown}
      disabled={isDisabled}
      className={cn(
        controlButtonClassName,
        "size-12 rounded-full bg-ios-grouped-cell shadow-ios-raised hover:bg-ios-grouped-cell active:scale-92 motion-safe:transition-transform motion-safe:duration-150 sm:size-10 sm:rounded-ios-sm [&_svg]:size-5.5",
        isShown && "bg-ios-tint text-(--ios-on-tint) hover:bg-ios-tint hover:text-(--ios-on-tint)",
      )}
      onClick={onToggle}
    >
      {children}
    </button>
  );
}
