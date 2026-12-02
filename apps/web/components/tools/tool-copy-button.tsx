"use client";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { copyText } from "../../lib/copy-text";
import { iosChipButtonClassName } from "../ios/ios-button-styles";

interface ToolCopyButtonProps {
  className?: string;
  copiedLabel: string;
  label: string;
  /** The text to copy; the button is disabled while it is empty. */
  value: string;
}

/** A tinted capsule that copies a value and confirms it for a moment. */
export function ToolCopyButton({ className, copiedLabel, label, value }: ToolCopyButtonProps) {
  const [copiedAt, setCopiedAt] = useState(0);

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
      className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4", className)}
      onClick={function startCopying() {
        void copyValue();
      }}
    >
      {copiedAt ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
      <span aria-live="polite">{copiedAt ? copiedLabel : label}</span>
    </button>
  );
}
