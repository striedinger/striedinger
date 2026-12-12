"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { IosGroupedPane } from "../ios/ios-grouped-pane";

const heightClassNames = {
  sm: "h-32",
  md: "h-56 lg:h-72",
  lg: "h-88 lg:h-128",
} as const;

interface ToolTextPaneProps {
  readonly action?: ReactNode;
  readonly footer?: ReactNode;
  readonly heading: string;
  readonly invalid?: boolean;
  readonly maxLength?: number;
  readonly monospace?: boolean;
  readonly onChange?: (value: string) => void;
  readonly placeholder?: string;
  readonly size?: keyof typeof heightClassNames;
  readonly value: string;
}

export function ToolTextPane<InputProps extends ToolTextPaneProps>({
  action,
  footer,
  heading,
  invalid = false,
  maxLength,
  monospace = false,
  onChange,
  placeholder,
  size = "md",
  value,
}: Readonly<InputProps>): React.JSX.Element {
  const headingId = useId();

  return (
    <IosGroupedPane heading={heading} headingId={headingId} action={action} footer={footer}>
      <div className="overflow-hidden rounded-ios-xl bg-ios-grouped-cell transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ios-tint/35 motion-reduce:transition-none">
        <textarea
          aria-labelledby={headingId}
          aria-invalid={invalid || undefined}
          readOnly={!onChange}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          className={cn(
            "block w-full resize-none bg-transparent px-4 py-3.5 text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label",
            monospace ? "font-mono text-[14px] leading-[22px]" : "text-ios-body",
            heightClassNames[size],
          )}
          onChange={
            onChange
              ? function updateValue(event: {
                  readonly currentTarget: { readonly value: string };
                }) {
                  onChange(event.currentTarget.value);
                }
              : undefined
          }
        />
      </div>
    </IosGroupedPane>
  );
}
