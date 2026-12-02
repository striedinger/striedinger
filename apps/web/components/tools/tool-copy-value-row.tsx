"use client";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { copyText } from "../../lib/copy-text";

interface ToolCopyValueRowProps {
  /** Announced after copying, such as "Copied". */
  copiedLabel: string;
  /** Names the copy action for assistive technology, such as "Copy". */
  copyLabel: string;
  label: string;
  monospace?: boolean;
  value: string;
}

/** A read-only result row that copies its value when tapped. */
export function ToolCopyValueRow({
  copiedLabel,
  copyLabel,
  label,
  monospace = false,
  value,
}: ToolCopyValueRowProps) {
  const [copiedAt, setCopiedAt] = useState(0);

  useEffect(
    function clearConfirmation() {
      if (!copiedAt) return;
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
          void copyText(value).then(function confirmCopy(copied) {
            if (copied) setCopiedAt(Date.now());
            return undefined;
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
