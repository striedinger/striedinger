"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId, useState } from "react";

import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { formatHex, formatOpaqueHex, parseColor } from "./color";

interface ColorFieldRowProps {
  readonly label: string;
  readonly onChange: (hex: string) => void;
  readonly value: string;
}

export function ColorFieldRow({ label, onChange, value }: ColorFieldRowProps): React.JSX.Element {
  const inputId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const color = parseColor(value);
  const isInvalid = draft !== null && parseColor(draft) === undefined;

  return (
    <li className={toolRowClassName}>
      <Text as="label" htmlFor={inputId} className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-3">
        <input
          id={inputId}
          value={draft ?? value}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={isInvalid || undefined}
          className={cn(
            "min-w-0 flex-1 bg-transparent text-right font-mono text-ios-subheadline caret-ios-tint outline-none focus:text-ios-label",
            isInvalid ? "text-ios-red focus:text-ios-red" : "text-ios-secondary-label",
          )}
          onChange={function updateDraft(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            const text = event.currentTarget.value;
            setDraft(text);
            const parsed = parseColor(text);
            if (parsed) onChange(formatHex(parsed));
          }}
          onBlur={function commitDraft() {
            setDraft(null);
          }}
        />
        <span
          className="relative size-7 shrink-0 overflow-hidden rounded-full ring-1 ring-ios-separator ring-inset"
          style={{ backgroundColor: color ? formatHex(color) : "transparent" }}
        >
          <input
            type="color"
            aria-label={label}
            value={color ? formatOpaqueHex(color) : "#000000"}
            className="absolute -inset-2 size-11 cursor-pointer border-0 bg-transparent p-0 opacity-0"
            onChange={function updateColor(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              const picked = parseColor(event.currentTarget.value);
              if (!picked) return;
              setDraft(null);
              onChange(formatHex({ ...picked, alpha: color?.alpha ?? 1 }));
            }}
          />
        </span>
      </span>
    </li>
  );
}
