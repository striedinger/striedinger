"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { CopyIconButton } from "./copy-icon-button";

interface EditableValueRowProps {
  copiedLabel: string;
  copyLabel: string;
  invalid?: boolean;
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  value: string;
}

/** A list row with a small label over a full-width monospace field and a copy button. */
export function EditableValueRow({
  copiedLabel,
  copyLabel,
  invalid = false,
  label,
  onChange,
  placeholder,
  value,
}: EditableValueRowProps) {
  const inputId = useId();

  return (
    <li className="relative flex items-center gap-2 py-2 pr-2 pl-4 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text as="label" htmlFor={inputId} className="text-ios-footnote text-ios-secondary-label">
          {label}
        </Text>
        <input
          id={inputId}
          type="text"
          value={value}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn(
            "min-w-0 bg-transparent font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label",
            invalid && "text-ios-red",
          )}
          onChange={function updateValue(event) {
            onChange(event.currentTarget.value);
          }}
        />
      </span>
      <CopyIconButton label={`${copyLabel} ${label}`} copiedLabel={copiedLabel} value={value} />
    </li>
  );
}
