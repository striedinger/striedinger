"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { useEffect, useState } from "react";

import { consumeResult } from "../../../../../../lib/consume-result";
import { copyText } from "../../../../../../lib/copy-text";

interface CopyIconButtonProps {
  readonly copiedLabel: string;
  readonly label: string;
  readonly value: string;
}

export function CopyIconButton({
  copiedLabel,
  label,
  value,
}: CopyIconButtonProps): React.JSX.Element {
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
    <button
      type="button"
      disabled={!value}
      aria-label={copiedAt ? copiedLabel : label}
      className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-4.5"
      onClick={function copyValue() {
        void consumeResult(copyText(value), function confirmCopy(copied) {
          if (copied) setCopiedAt(Date.now());
        });
      }}
    >
      {copiedAt ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
    </button>
  );
}
