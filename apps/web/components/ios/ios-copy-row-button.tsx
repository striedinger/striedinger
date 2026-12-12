"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { useEffect, useState } from "react";

import { copyText } from "../../lib/copy-text";
import { hasText } from "../../lib/values";

interface IosCopyRowButtonProps {
  readonly copiedLabel: string;
  readonly label: string;
  readonly value: string | null;
}

export function IosCopyRowButton({
  copiedLabel,
  label,
  value,
}: IosCopyRowButtonProps): React.JSX.Element {
  const [copiedAt, setCopiedAt] = useState(0);
  const copied = copiedAt !== 0;

  useEffect(
    function clearConfirmation(): (() => void) | undefined {
      if (!copiedAt) return undefined;
      const timeoutId = window.setTimeout(function resetCopied() {
        setCopiedAt(0);
      }, 2_000);
      return function cancelReset() {
        window.clearTimeout(timeoutId);
      };
    },
    [copiedAt],
  );

  async function copyValue() {
    if (hasText(value) && (await copyText(value))) setCopiedAt(Date.now());
  }

  return (
    <button
      type="button"
      disabled={!hasText(value)}
      className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-ios-body text-ios-tint transition-colors duration-150 outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed disabled:text-ios-tertiary-label motion-reduce:transition-none [&_svg]:size-5"
      onClick={function startCopying() {
        void copyValue();
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}
