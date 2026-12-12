"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasContent } from "../../../../../../components/ios/has-content";

interface CleaningStepRowProps {
  readonly checked: boolean;
  readonly children?: ReactNode;
  readonly label: string;
  readonly moveDownLabel: string;
  readonly moveUpLabel: string;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly onMoveDown: (() => void) | undefined;
  readonly onMoveUp: (() => void) | undefined;
}

const moveButtonClassName =
  "flex size-8 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-fill disabled:text-ios-tertiary-label [&_svg]:size-4";

export function CleaningStepRow<Props extends CleaningStepRowProps>({
  checked,
  children,
  label,
  moveDownLabel,
  moveUpLabel,
  onCheckedChange,
  onMoveDown,
  onMoveUp,
}: Readonly<Props>): React.JSX.Element {
  return (
    <li className="relative flex flex-col not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <div className="flex min-h-11 items-center gap-1 pr-2">
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5 pl-4 text-left outline-none select-none focus-visible:bg-ios-fill"
          onClick={function toggle() {
            onCheckedChange(!checked);
          }}
        >
          <span
            aria-hidden="true"
            className={cn(
              "relative h-7.75 w-12.75 shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none",
              checked ? "bg-ios-green" : "bg-ios-fill",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 left-0.5 size-6.75 rounded-full bg-white shadow-ios-raised transition-transform duration-200 ease-ios motion-reduce:transition-none",
                checked && "translate-x-5",
              )}
            />
          </span>
          <Text as="span" className="min-w-0 text-ios-body text-ios-label">
            {label}
          </Text>
        </button>
        <button
          type="button"
          aria-label={`${moveUpLabel}: ${label}`}
          disabled={!onMoveUp}
          className={moveButtonClassName}
          onClick={onMoveUp}
        >
          <ChevronUpIcon strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`${moveDownLabel}: ${label}`}
          disabled={!onMoveDown}
          className={moveButtonClassName}
          onClick={onMoveDown}
        >
          <ChevronDownIcon strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
      {checked && hasContent(children) ? (
        <div className="flex flex-col gap-2 px-4 pb-3">{children}</div>
      ) : null}
    </li>
  );
}
