"use client";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { useEffect, useState } from "react";

import { copyText } from "../../../../../../lib/copy-text";

interface CopyIconButtonProps {
  copiedLabel: string;
  /** Names what is copied for assistive technology, such as "Copy Hexadecimal". */
  label: string;
  value: string;
}

/** A round tinted icon button that copies a value and shows a check for a moment. */
export function CopyIconButton({ copiedLabel, label, value }: CopyIconButtonProps) {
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
    <button
      type="button"
      disabled={!value}
      aria-label={copiedAt ? copiedLabel : label}
      className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-4.5"
      onClick={function copyValue() {
        void copyText(value).then(function confirmCopy(copied) {
          if (copied) setCopiedAt(Date.now());
          return undefined;
        });
      }}
    >
      {copiedAt ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
    </button>
  );
}
