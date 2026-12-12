"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { consumeResult } from "../../lib/consume-result";
import { copyText } from "../../lib/copy-text";

interface ToolCopyValueRowProps {
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly label: string;
  readonly monospace?: boolean;
  readonly value: string;
}

export function ToolCopyValueRow({
  copiedLabel,
  copyLabel,
  label,
  monospace = false,
  value,
}: ToolCopyValueRowProps): React.JSX.Element {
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
    <li className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <button
        type="button"
        disabled={!value}
        aria-label={`${copyLabel} ${label}`}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
        onClick={function copyValue() {
          void consumeResult(copyText(value), function confirmCopy(copied) {
            if (copied) setCopiedAt(Date.now());
          });
        }}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text as="span" className="text-ios-footnote text-ios-secondary-label">
            {label}
          </Text>
          <Text
            as="span"
            family={monospace ? "mono" : undefined}
            className={cn(
              "wrap-anywhere text-ios-label",
              monospace ? "text-ios-subheadline" : "text-ios-body",
            )}
          >
            {value || "—"}
          </Text>
        </span>
        <span className="flex shrink-0 text-ios-tint [&_svg]:size-4.5" aria-live="polite">
          {copiedAt ? (
            <>
              <CheckIcon aria-hidden="true" />
              <span className="sr-only">{copiedLabel}</span>
            </>
          ) : (
            <CopyIcon aria-hidden="true" />
          )}
        </span>
      </button>
    </li>
  );
}
