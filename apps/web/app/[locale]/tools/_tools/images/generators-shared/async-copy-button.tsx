"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { CopyIcon } from "@workspace/icons/copy-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { copyText } from "../../../../../../lib/copy-text";

interface AsyncCopyButtonProps {
  readonly className?: string;
  readonly copiedLabel: string;
  readonly disabled?: boolean;
  readonly getValue: () => Promise<string>;
  readonly label: string;
  readonly onError?: () => void;
}

export function AsyncCopyButton({
  className,
  copiedLabel,
  disabled = false,
  getValue,
  label,
  onError,
}: AsyncCopyButtonProps): React.JSX.Element {
  const [copiedAt, setCopiedAt] = useState(0);
  const [isWorking, setIsWorking] = useState(false);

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
