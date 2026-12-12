"use client";
import type * as React from "react";

import { toolRowInputClassName } from "../../../../../../components/tools/tool-row-styles";

interface InlineNumberInputProps {
  readonly label: string;
  readonly min?: number;
  readonly onChange: (value: number) => void;
  readonly value: number;
}

export function InlineNumberInput({
  label,
  min,
  onChange,
  value,
}: InlineNumberInputProps): React.JSX.Element {
  return (
    <input
      type="number"
      inputMode="decimal"
      step="any"
      aria-label={label}
      min={min}
      className={toolRowInputClassName}
      value={Number.isNaN(value) ? "" : value}
      onChange={function updateValue(event: {
        readonly currentTarget: { readonly valueAsNumber: number };
      }) {
        onChange(event.currentTarget.valueAsNumber);
      }}
    />
  );
}
