"use client";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import { toolRowClassName, toolRowInputClassName } from "./tool-row-styles";

interface ToolNumberRowProps {
  label: string;
  max?: number;
  min?: number;
  onChange: (value: number) => void;
  step?: number | "any";
  /** A unit shown after the value, such as `px` or `%`. */
  unit?: string;
  /** `NaN` shows an empty field. */
  value: number;
}

/** A list row with a label and a right-aligned numeric field. */
export function ToolNumberRow({
  label,
  max,
  min,
  onChange,
  step = "any",
  unit,
  value,
}: ToolNumberRowProps) {
  const inputId = useId();

  return (
    <li className={toolRowClassName}>
      <Text as="label" htmlFor={inputId} className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-1">
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          className={toolRowInputClassName}
          value={Number.isNaN(value) ? "" : value}
          min={min}
          max={max}
          step={step}
          onChange={function updateValue(event) {
            onChange(event.currentTarget.valueAsNumber);
          }}
        />
        {unit ? (
          <Text as="span" className="shrink-0 text-ios-body text-ios-secondary-label">
            {unit}
          </Text>
        ) : null}
      </span>
    </li>
  );
}
