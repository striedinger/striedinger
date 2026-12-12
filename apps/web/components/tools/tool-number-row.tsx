"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import { hasText } from "../../lib/values";
import { toolRowClassName, toolRowInputClassName } from "./tool-row-styles";

interface ToolNumberRowProps {
  readonly label: string;
  readonly max?: number;
  readonly min?: number;
  readonly onChange: (value: number) => void;
  readonly step?: number | "any";
  readonly unit?: string;
  readonly value: number;
}

export function ToolNumberRow({
  label,
  max,
  min,
  onChange,
  step = "any",
  unit,
  value,
}: ToolNumberRowProps): React.JSX.Element {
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
          onChange={function updateValue(event: {
            readonly currentTarget: { readonly valueAsNumber: number };
          }) {
            onChange(event.currentTarget.valueAsNumber);
          }}
        />
        {hasText(unit) ? (
          <Text as="span" className="shrink-0 text-ios-body text-ios-secondary-label">
            {unit}
          </Text>
        ) : null}
      </span>
    </li>
  );
}
