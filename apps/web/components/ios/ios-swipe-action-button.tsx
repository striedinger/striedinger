import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

export interface IosSwipeAction {
  readonly colorClassName: string;
  readonly icon: ReactNode;
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
}

interface IosSwipeActionButtonProps {
  readonly action: IosSwipeAction;
  readonly hidden: boolean;
  readonly onSelect: () => void;
}

export function IosSwipeActionButton<Props extends IosSwipeActionButtonProps>({
  action,
  hidden,
  onSelect,
}: Readonly<Props>): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={action.label}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      className={cn(
        "flex min-w-0 flex-1 items-center justify-center text-white outline-none focus-visible:brightness-110 [&_svg]:size-5.5 [&_svg]:shrink-0",
        action.colorClassName,
      )}
      onClick={onSelect}
    >
      {action.icon}
    </button>
  );
}
