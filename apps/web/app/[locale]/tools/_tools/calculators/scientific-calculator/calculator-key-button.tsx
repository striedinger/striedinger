"use client";

import type { KeyboardEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { CalculatorKeyTone } from "./calculator-keys";

interface CalculatorKeyButtonProps {
  ariaLabel?: string | undefined;
  isActive?: boolean | undefined;
  label: string;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onPress: () => void;
  tone: CalculatorKeyTone;
  wide?: boolean | undefined;
}

const toneClassNames: Readonly<Record<CalculatorKeyTone, string>> = {
  digit: "bg-ios-secondary-fill text-ios-title3 text-ios-label",
  operator: "bg-ios-orange text-ios-title2 text-white",
  accent: "bg-ios-orange text-ios-title2 text-white",
  control: "bg-ios-tertiary-fill text-ios-callout font-semibold text-ios-label",
  function: "bg-ios-tertiary-fill text-ios-callout text-ios-label",
};

/** One key of the calculator keypad, pressed state included for toggles such as 2nd. */
export function CalculatorKeyButton({
  ariaLabel,
  isActive,
  label,
  onKeyDown,
  onPress,
  tone,
  wide = false,
}: CalculatorKeyButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={isActive}
      className={cn(
        "flex h-12 min-w-0 items-center justify-center rounded-ios-lg transition-[transform,opacity] duration-100 outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-95 active:opacity-70 motion-reduce:transition-none",
        toneClassNames[tone],
        wide && "col-span-2",
        isActive && "bg-ios-tint text-white",
      )}
      onClick={onPress}
      onKeyDown={onKeyDown}
    >
      {label}
    </button>
  );
}
