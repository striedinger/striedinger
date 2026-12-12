"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";

interface ListActionRowProps {
  readonly disabled?: boolean;
  readonly label: string;
  readonly onClick: () => void;
}

export function ListActionRow({
  disabled = false,
  label,
  onClick,
}: ListActionRowProps): React.JSX.Element {
  return (
    <li className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <button
        type="button"
        disabled={disabled}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-ios-tint outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed disabled:text-ios-tertiary-label [&_svg]:size-4.5"
        onClick={onClick}
      >
        <PlusIcon aria-hidden="true" />
        <Text as="span" className="text-ios-body">
          {label}
        </Text>
      </button>
    </li>
  );
}
