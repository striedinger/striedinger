"use client";
import type * as React from "react";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { consumeResult } from "../../../../../../lib/consume-result";
import { copyText } from "../../../../../../lib/copy-text";

interface PaletteSwatchProps {
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly hex: string;
  readonly label: string;
  readonly lock?: {
    readonly isLocked: boolean;
    readonly label: string;
    readonly onToggle: () => void;
  };
  readonly textColor: string;
}

export function PaletteSwatch({
  copiedLabel,
  copyLabel,
  hex,
  label,
  lock,
  textColor,
}: PaletteSwatchProps): React.JSX.Element {
  const [copiedAt, setCopiedAt] = useState(0);

  useEffect(
    function clearConfirmation(): (() => void) | undefined {
      if (!copiedAt) return undefined;
      const timeoutId = window.setTimeout(function resetCopied() {
        setCopiedAt(0);
      }, 1_500);
      return function cancelReset() {
        window.clearTimeout(timeoutId);
      };
    },
    [copiedAt],
  );

  return (
    <div className="relative flex min-w-0 flex-col overflow-hidden rounded-ios-lg bg-ios-grouped-cell shadow-ios-raised">
      <button
        type="button"
        aria-label={`${copyLabel} ${hex}`}
        className="flex h-20 items-end p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ios-tint focus-visible:ring-inset active:opacity-80"
        style={{ backgroundColor: hex, color: textColor }}
        onClick={function copyHex() {
          void consumeResult(copyText(hex), function confirmCopy(copied) {
            if (copied) setCopiedAt(Date.now());
          });
        }}
      >
        <span aria-live="polite" className="text-xs font-semibold">
          {copiedAt ? copiedLabel : ""}
        </span>
      </button>
      <span className="flex flex-col px-2 py-1.5">
        <Text as="span" className="truncate text-ios-caption1 font-semibold text-ios-label">
          {label}
        </Text>
        <Text
          as="span"
          family="mono"
          className="truncate text-ios-caption2 text-ios-secondary-label"
        >
          {hex}
        </Text>
      </span>
      {lock ? (
        <button
          type="button"
          aria-pressed={lock.isLocked}
          aria-label={lock.label}
          className={cn(
            "absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ios-tint [&_svg]:size-3.5",
            lock.isLocked ? "bg-ios-label text-ios-background" : "bg-ios-glass text-ios-label",
          )}
          onClick={lock.onToggle}
        >
          <LockIcon aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
