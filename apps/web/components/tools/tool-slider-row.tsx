"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

interface ToolSliderRowProps {
  readonly formatValue?: (value: number) => string;
  readonly label: string;
  readonly max: number;
  readonly min: number;
  readonly onChange: (value: number) => void;
  readonly step?: number;
  readonly value: number;
}

export function ToolSliderRow({
  formatValue = String,
  label,
  max,
  min,
  onChange,
  step = 1,
  value,
}: ToolSliderRowProps): React.JSX.Element {
  const inputId = useId();
  const progress = max === min ? 0 : ((value - min) / (max - min)) * 100;

  return (
    <li className="relative flex flex-col gap-2 px-4 pt-2.5 pb-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <span className="flex items-center justify-between gap-4">
        <Text as="label" htmlFor={inputId} className="text-ios-body text-ios-label">
          {label}
        </Text>
        <Text
          as="output"
          htmlFor={inputId}
          className="text-ios-body text-ios-secondary-label tabular-nums"
        >
          {formatValue(value)}
        </Text>
      </span>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        className="h-7 w-full cursor-pointer appearance-none bg-transparent outline-none [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-ios-raised [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-(image:--tool-slider-track) [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-(image:--tool-slider-track) [&::-webkit-slider-thumb]:-mt-3 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-ios-raised focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-ios-tint/50"
        style={{
          "--tool-slider-track": `linear-gradient(to right, var(--ios-tint) ${progress}%, var(--ios-fill) ${progress}%)`,
        }}
        onChange={function updateValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          onChange(event.currentTarget.valueAsNumber);
        }}
      />
    </li>
  );
}
