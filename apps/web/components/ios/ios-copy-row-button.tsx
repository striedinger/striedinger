"use client";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { useEffect, useState } from "react";

import { copyText } from "../../lib/copy-text";

interface IosCopyRowButtonProps {
  copiedLabel: string;
  label: string;
  /** The text to copy, or `null` to disable the row. */
  value: string | null;
}

/** A tinted list-row button that copies a value and briefly confirms it. */
export function IosCopyRowButton({ copiedLabel, label, value }: IosCopyRowButtonProps) {
  const [copiedAt, setCopiedAt] = useState(0);
  const copied = copiedAt !== 0;

  useEffect(
    function clearConfirmation() {
      if (!copiedAt) return;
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
    if (value && (await copyText(value))) setCopiedAt(Date.now());
  }

  return (
    <button
      type="button"
      disabled={!value}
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
