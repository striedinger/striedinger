"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { anchors, type Anchor } from "./transform-geometry";

interface AnchorPickerProps {
  readonly anchorLabels: Readonly<Record<Anchor, string>>;
  readonly label: string;
  readonly onChange: (anchor: Anchor) => void;
  readonly value: Anchor;
}

export function AnchorPicker({
  anchorLabels,
  label,
  onChange,
  value,
}: AnchorPickerProps): React.JSX.Element {
  const labelId = useId();
  return (
    <li className="relative flex min-h-11 items-center justify-between gap-4 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <Text as="span" id={labelId} className="text-ios-body text-ios-label">
        {label}
      </Text>
      <span
        aria-labelledby={labelId}
        className="grid grid-cols-3 gap-1 rounded-ios-sm bg-ios-tertiary-fill p-1"
      >
        {anchors.map(function renderAnchor(anchor) {
          const isSelected = anchor === value;
          return (
            <button
              key={anchor}
              type="button"

              aria-pressed={isSelected}
              aria-label={anchorLabels[anchor]}
              title={anchorLabels[anchor]}
              className="flex size-7 items-center justify-center rounded-ios-xs outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60"
              onClick={function selectAnchor() {
                onChange(anchor);
              }}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2.5 rounded-full transition-colors duration-150 motion-reduce:transition-none",
                  isSelected ? "bg-ios-tint" : "bg-ios-tertiary-label",
                )}
              />
            </button>
          );
        })}
      </span>
    </li>
  );
}
