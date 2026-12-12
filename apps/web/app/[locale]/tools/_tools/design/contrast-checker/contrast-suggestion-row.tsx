"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";

interface ContrastSuggestionRowProps {
  readonly applyLabel: string;
  readonly hex: string | undefined;
  readonly isUnchanged: boolean;
  readonly label: string;
  readonly onApply: (hex: string) => void;
  readonly ratio: string;
  readonly unavailableLabel: string;
  readonly unchangedLabel: string;
}

export function ContrastSuggestionRow({
  applyLabel,
  hex,
  isUnchanged,
  label,
  onApply,
  ratio,
  unavailableLabel,
  unchangedLabel,
}: ContrastSuggestionRowProps): React.JSX.Element {
  return (
    <li className={toolRowClassName}>
      <span className="flex min-w-0 flex-col">
        <Text as="span" className="text-ios-body text-ios-label">
          {label}
        </Text>
        <Text as="span" className="text-ios-footnote text-ios-secondary-label">
          {hex === undefined
            ? unavailableLabel
            : isUnchanged
              ? unchangedLabel
              : `${hex} · ${ratio}`}
        </Text>
      </span>
      {hex !== undefined && !isUnchanged ? (
        <span className="flex shrink-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="size-7 rounded-full ring-1 ring-ios-separator ring-inset"
            style={{ backgroundColor: hex }}
          />
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function applySuggestion() {
              onApply(hex);
            }}
          >
            {applyLabel}
          </button>
        </span>
      ) : null}
    </li>
  );
}
