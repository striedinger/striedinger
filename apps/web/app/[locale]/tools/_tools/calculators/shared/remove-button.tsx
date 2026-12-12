"use client";
import type * as React from "react";

import { TrashIcon } from "@workspace/icons/trash-icon";

interface RemoveButtonProps {
  readonly label: string;
  readonly onClick: () => void;
}

export function RemoveButton({ label, onClick }: RemoveButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-full text-ios-red outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4.5"
      onClick={onClick}
    >
      <TrashIcon aria-hidden="true" />
    </button>
  );
}
