"use client";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";

interface ContrastSuggestionRowProps {
  applyLabel: string;
  /** The suggested hex, or `undefined` with `unavailableLabel` shown instead. */
  hex: string | undefined;
  isUnchanged: boolean;
  label: string;
  onApply: (hex: string) => void;
  ratio: string;
  unavailableLabel: string;
  unchangedLabel: string;
}

/** A suggested color with its swatch, contrast ratio, and a button that applies it. */
export function ContrastSuggestionRow({
  applyLabel,
  hex,
  isUnchanged,
  label,
  onApply,
  ratio,
  unavailableLabel,
  unchangedLabel,
}: ContrastSuggestionRowProps) {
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
