import type * as React from "react";
import type { ReactNode } from "react";

interface NoteFormatIconButtonProps {
  readonly children: ReactNode;
  readonly disabled?: boolean;
  readonly label: string;
  readonly onClick: () => void;
  readonly pressed?: boolean;
}

export function NoteFormatIconButton<Props extends NoteFormatIconButtonProps>({
  children,
  disabled = false,
  label,
  onClick,
  pressed,
}: Readonly<Props>): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      className="flex h-11 items-center justify-center text-ios-label outline-none not-last:border-r-[0.5px] not-last:border-ios-separator focus-visible:bg-ios-fill disabled:text-ios-tertiary-label aria-pressed:bg-ios-tint aria-pressed:text-black [&_svg]:size-5.5"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
