"use client";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { copyText } from "../../../../../../lib/copy-text";

interface AsyncCopyButtonProps {
  className?: string;
  copiedLabel: string;
  disabled?: boolean;
  /** Builds the text when tapped, for values too costly to keep ready, such as data URIs. */
  getValue: () => Promise<string>;
  label: string;
  onError?: () => void;
}

/** A tinted capsule that builds a value on demand, copies it, and confirms for a moment. */
export function AsyncCopyButton({
  className,
  copiedLabel,
  disabled = false,
  getValue,
  label,
  onError,
}: AsyncCopyButtonProps) {
  const [copiedAt, setCopiedAt] = useState(0);
  const [isWorking, setIsWorking] = useState(false);

  useEffect(
    function clearConfirmation() {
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
    setIsWorking(true);
    try {
      if (await copyText(await getValue())) setCopiedAt(Date.now());
    } catch {
      onError?.();
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <button
      type="button"
      disabled={disabled || isWorking}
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
