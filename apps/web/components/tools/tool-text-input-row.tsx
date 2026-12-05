"use client";

import type { HTMLInputTypeAttribute } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { toolRowClassName, toolRowInputClassName } from "./tool-row-styles";

interface ToolTextInputRowProps {
  label: string;
  monospace?: boolean;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: Extract<
    HTMLInputTypeAttribute,
    "text" | "url" | "email" | "tel" | "password" | "date" | "time" | "datetime-local" | "search"
  >;
  value: string;
}

/** A list row with a label and a right-aligned text field. */
export function ToolTextInputRow({
  label,
  monospace = false,
  onChange,
  placeholder,
  type = "text",
  value,
}: ToolTextInputRowProps) {
  const inputId = useId();

  return (
    <li className={toolRowClassName}>
      <Text as="label" htmlFor={inputId} className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <input
        id={inputId}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(toolRowInputClassName, monospace && "font-mono text-ios-subheadline")}
        onChange={function updateValue(event) {
          onChange(event.currentTarget.value);
        }}
      />
    </li>
  );
}
