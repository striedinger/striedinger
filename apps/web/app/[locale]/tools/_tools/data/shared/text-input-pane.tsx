"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { hasText } from "../../../../../../lib/values";

interface TextInputPaneProps {
  readonly action?: ReactNode;
  readonly error?: string | undefined;
  readonly footer?: string | undefined;
  readonly heading: string;
  readonly onChange: (value: string) => void;
  readonly placeholder: string;
  readonly size?: "lg" | "md" | "sm";
  readonly value: string;
}

export function TextInputPane<Props extends TextInputPaneProps>({
  action,
  error,
  footer,
  heading,
  onChange,
  placeholder,
  size = "md",
  value,
}: Readonly<Props>): React.JSX.Element {
  return (
    <ToolTextPane
      heading={heading}
      value={value}
      placeholder={placeholder}
      monospace
      size={size}
      invalid={Boolean(error)}
      onChange={onChange}
      action={action}
      footer={
        <div aria-live="polite" className="flex flex-col gap-1">
          {hasText(error) ? (
            <Text className="text-ios-footnote wrap-anywhere text-ios-red">{error}</Text>
          ) : null}
          {hasText(footer) ? (
            <Text className="text-ios-footnote text-ios-secondary-label">{footer}</Text>
          ) : null}
        </div>
      }
    />
  );
}
