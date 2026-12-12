import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

interface ViewerIconButtonProps {
  readonly children: ReactNode;
  readonly label: string;
  readonly onClick: () => void;
}

export function ViewerIconButton<Props extends ViewerIconButtonProps>({
  children,
  label,
  onClick,
}: Readonly<Props>): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(iosChipButtonClassName, "w-9 justify-center px-0 [&_svg]:size-4.5")}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
