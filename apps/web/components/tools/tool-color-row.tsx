"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import { toolRowClassName } from "./tool-row-styles";

interface ToolColorRowProps {
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly value: string;
}

export function ToolColorRow({ label, onChange, value }: ToolColorRowProps): React.JSX.Element {
  const inputId = useId();

  return (
    <li className={toolRowClassName}>
      <Text as="label" htmlFor={inputId} className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <span className="flex items-center gap-3">
        <Text
          as="span"
          family="mono"
          className="text-ios-subheadline text-ios-secondary-label uppercase"
        >
          {value}
        </Text>
        <span className="relative size-7 shrink-0 overflow-hidden rounded-full ring-1 ring-ios-separator ring-inset">
          <input
            id={inputId}
            type="color"
            value={value}
            className="absolute -inset-2 size-11 cursor-pointer border-0 bg-transparent p-0"
            onChange={function updateColor(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              onChange(event.currentTarget.value);
            }}
          />
        </span>
      </span>
    </li>
  );
}
