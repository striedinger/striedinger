"use client";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import { toolRowClassName } from "./tool-row-styles";

interface ToolSelectOption<Value extends string> {
  label: string;
  value: Value;
}

interface ToolSelectRowProps<Value extends string> {
  label: string;
  onChange: (value: Value) => void;
  options: readonly ToolSelectOption<Value>[];
  value: Value;
}

/**
 * A list row whose value opens the platform picker, which on iPhone is the native wheel, like
 * a Settings row with a pop-up menu.
 */
export function ToolSelectRow<Value extends string>({
  label,
  onChange,
  options,
  value,
}: ToolSelectRowProps<Value>) {
  const selectId = useId();

  return (
    <li className={toolRowClassName}>
      <Text as="label" htmlFor={selectId} className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <span className="relative flex min-w-0 items-center gap-1 text-ios-secondary-label">
        <select
          id={selectId}
          value={value}
          className="min-w-0 cursor-pointer appearance-none truncate bg-transparent pr-4 text-right text-ios-body text-ios-secondary-label outline-none focus-visible:text-ios-tint"
          onChange={function selectValue(event) {
            const selected = options.find(function matchesValue(option) {
              return option.value === event.currentTarget.value;
            });
            if (selected) onChange(selected.value);
          }}
        >
          {options.map(function renderOption(option) {
            return (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            );
          })}
        </select>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-0 flex flex-col text-ios-tertiary-label [&_svg]:-my-0.5 [&_svg]:size-2.5"
        >
          <ChevronUpIcon strokeWidth={3} />
          <ChevronDownIcon strokeWidth={3} />
        </span>
      </span>
    </li>
  );
}
