"use client";

import { toolRowInputClassName } from "../../../../../../components/tools/tool-row-styles";

interface InlineNumberInputProps {
  label: string;
  min?: number;
  onChange: (value: number) => void;
  value: number;
}

export function InlineNumberInput({ label, min, onChange, value }: InlineNumberInputProps) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step="any"
      aria-label={label}
      min={min}
      className={toolRowInputClassName}
      value={Number.isNaN(value) ? "" : value}
      onChange={function updateValue(event) {
        onChange(event.currentTarget.valueAsNumber);
      }}
    />
  );
}
