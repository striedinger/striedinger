import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

interface ViewerIconButtonProps {
  children: ReactNode;
  label: string;
  onClick: () => void;
}

/** A round toolbar button showing only an icon, named for assistive technology and on hover. */
export function ViewerIconButton({ children, label, onClick }: ViewerIconButtonProps) {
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
