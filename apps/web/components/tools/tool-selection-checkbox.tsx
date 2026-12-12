import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { cn } from "@workspace/ui/lib/utils";

interface ToolSelectionCheckboxProps {
  readonly checked: boolean | "mixed";
  readonly disabled?: boolean;
  readonly label: string;
  readonly onToggle: () => void;
}

export function ToolSelectionCheckbox({
  checked,
  disabled = false,
  label,
  onToggle,
}: ToolSelectionCheckboxProps): React.JSX.Element {
  return (
    <label className="relative flex size-11 shrink-0 items-center justify-center has-disabled:opacity-30 has-focus-visible:[&>span]:ring-2 has-focus-visible:[&>span]:ring-ios-tint/50">
      <input
        type="checkbox"
        className="sr-only"
        aria-label={label}
        disabled={disabled}
        checked={checked === true}
        onChange={onToggle}
        ref={function reflectMixedState<InputType extends HTMLInputElement>(
          input: Readonly<InputType> | null,
        ) {
          if (input) Object.assign(input, { indeterminate: checked === "mixed" });
        }}
      />
      <span
        className={cn(
          "flex size-5.5 items-center justify-center rounded-full text-white transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-3.5",
          checked === false ? "border-2 border-ios-tertiary-label" : "bg-ios-tint",
        )}
      >
        {checked === true ? <CheckIcon strokeWidth={3.4} /> : null}
        {checked === "mixed" ? <span className="h-0.5 w-2.5 rounded-full bg-white" /> : null}
      </span>
    </label>
  );
}
