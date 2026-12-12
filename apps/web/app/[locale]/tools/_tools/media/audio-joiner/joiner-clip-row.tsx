import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { XIcon } from "@workspace/icons/x-icon";
import { Text } from "@workspace/ui/components/text";

interface JoinerClipRowProps {
  readonly canMoveDown: boolean;
  readonly canMoveUp: boolean;
  readonly detail: string;
  readonly labels: { readonly moveDown: string; readonly moveUp: string; readonly remove: string };
  readonly name: string;
  readonly onMove: (offset: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly position: number;
}

const iconButtonClassName =
  "flex size-8 items-center justify-center rounded-full bg-ios-fill text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-3.5";

export function JoinerClipRow({
  canMoveDown,
  canMoveUp,
  detail,
  labels,
  name,
  onMove,
  onRemove,
  position,
}: JoinerClipRowProps): React.JSX.Element {
  return (
    <li className="relative flex min-h-14 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-12 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <Text
        as="span"
        className="w-5 shrink-0 text-center text-ios-subheadline font-semibold text-ios-secondary-label tabular-nums"
      >
        {position}
      </Text>
      <span className="flex min-w-0 flex-1 flex-col">
        <Text as="span" className="truncate text-ios-body text-ios-label">
          {name}
        </Text>
        <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {detail}
        </Text>
      </span>
      <span className="flex shrink-0 gap-1.5">
        <button
          type="button"
          aria-label={`${labels.moveUp}: ${name}`}
          disabled={!canMoveUp}
          className={iconButtonClassName}
          onClick={function moveUp() {
            onMove(-1);
          }}
        >
          <ChevronUpIcon aria-hidden="true" strokeWidth={2.6} />
        </button>
        <button
          type="button"
          aria-label={`${labels.moveDown}: ${name}`}
          disabled={!canMoveDown}
          className={iconButtonClassName}
          onClick={function moveDown() {
            onMove(1);
          }}
        >
          <ChevronDownIcon aria-hidden="true" strokeWidth={2.6} />
        </button>
        <button
          type="button"
          aria-label={`${labels.remove}: ${name}`}
          className={iconButtonClassName}
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" strokeWidth={2.6} />
        </button>
      </span>
    </li>
  );
}
