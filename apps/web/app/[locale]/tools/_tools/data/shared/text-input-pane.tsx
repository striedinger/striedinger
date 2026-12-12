"use client";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { hasText } from "../../../../../../lib/values";

interface TextInputPaneProps {
  action?: ReactNode;
  error?: string | undefined;
  footer?: string | undefined;
  heading: string;
  onChange: (value: string) => void;
  placeholder: string;
  size?: "lg" | "md" | "sm";
  value: string;
}

export function TextInputPane({
  action,
  error,
  footer,
  heading,
  onChange,
  placeholder,
  size = "md",
  value,
}: TextInputPaneProps) {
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
