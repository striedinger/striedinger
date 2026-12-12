"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useId } from "react";

import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { hasText } from "../../../../../../lib/values";

interface ThreadPostCardProps {
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly counterLabel: string;
  readonly heading: string;
  readonly isOver: boolean;
  readonly onChange: (value: string) => void;
  readonly overLabel: string | null;
  readonly value: string;
}

export function ThreadPostCard({
  copiedLabel,
  copyLabel,
  counterLabel,
  heading,
  isOver,
  onChange,
  overLabel,
  value,
}: ThreadPostCardProps): React.JSX.Element {
  const headingId = useId();

  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-end justify-between gap-3 px-5">
        <Text
          as="h3"
          id={headingId}
          className="text-ios-subheadline font-semibold text-ios-secondary-label"
        >
          {heading}
        </Text>
        <ToolCopyButton label={copyLabel} copiedLabel={copiedLabel} value={value} />
      </div>
      <div
        className={cn(
          "overflow-hidden rounded-ios-xl bg-ios-grouped-cell focus-within:ring-2",
          isOver ? "ring-2 ring-ios-red/60" : "focus-within:ring-ios-tint/35",
        )}
      >
        <textarea
          aria-labelledby={headingId}
          aria-invalid={isOver || undefined}
          value={value}
          rows={Math.min(10, Math.max(3, value.split("\n").length + Math.ceil(value.length / 60)))}
          className="block w-full resize-none bg-transparent px-4 pt-3 pb-1 text-ios-body text-ios-label caret-ios-tint outline-none"
          onChange={function updatePost(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange(event.currentTarget.value);
          }}
        />
        <Text
          as="p"
          aria-live="polite"
          className={cn(
            "px-4 pb-2.5 text-right text-ios-footnote tabular-nums",
            isOver ? "font-semibold text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {hasText(overLabel) ? `${overLabel} · ` : null}
          {counterLabel}
        </Text>
      </div>
    </li>
  );
}
