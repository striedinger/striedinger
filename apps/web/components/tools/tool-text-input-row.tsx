"use client";
import type * as React from "react";
import type { HTMLInputTypeAttribute } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { toolRowClassName, toolRowInputClassName } from "./tool-row-styles";

interface ToolTextInputRowProps {
  readonly label: string;
  readonly monospace?: boolean;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly type?: Extract<
    HTMLInputTypeAttribute,
    "text" | "url" | "email" | "tel" | "password" | "date" | "time" | "datetime-local" | "search"
  >;
  readonly value: string;
}

export function ToolTextInputRow({
  label,
  monospace = false,
  onChange,
  placeholder,
  type = "text",
  value,
}: ToolTextInputRowProps): React.JSX.Element {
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
        onChange={function updateValue(event: {
          readonly currentTarget: { readonly value: string };
        }) {
          onChange(event.currentTarget.value);
        }}
      />
    </li>
  );
}
