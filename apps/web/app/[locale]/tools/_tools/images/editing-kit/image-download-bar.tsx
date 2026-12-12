"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { iosGlassClassName } from "../../../../../../components/ios/ios-glass";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { hasText } from "../../../../../../lib/values";

interface ImageDownloadBarProps {
  readonly disabled?: boolean;
  readonly isBusy: boolean;
  readonly labels: {
    readonly download: string;
    readonly downloadZip?: string;
    readonly processing: string;
    readonly processingCount?: string;
  };
  readonly onDownload: () => void;
  readonly onDownloadZip?: (() => void) | undefined;
  readonly progress?: { readonly done: number; readonly total: number } | null;
}

export function ImageDownloadBar({
  disabled = false,
  isBusy,
  labels,
  onDownload,
  onDownloadZip,
  progress,
}: ImageDownloadBarProps): React.JSX.Element {
  const processingLabel =
    progress && progress.total > 1 && hasText(labels.processingCount)
      ? formatMessage(labels.processingCount, progress)
      : labels.processing;

  return (
    <IosFloatingActionBar className="gap-3">
      <button
        type="button"
        disabled={disabled || isBusy}
        aria-busy={isBusy}
        className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-xs")}
        onClick={onDownload}
      >
        <DownloadIcon aria-hidden="true" />
        <span aria-live="polite">{isBusy ? processingLabel : labels.download}</span>
      </button>
      {onDownloadZip && hasText(labels.downloadZip) ? (
        <button
          type="button"
          disabled={disabled || isBusy}
          className={cn(
            "pointer-events-auto flex h-12.5 shrink-0 items-center rounded-full px-5 text-ios-body font-semibold text-ios-tint outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none",
            iosGlassClassName,
          )}
          onClick={onDownloadZip}
        >
          {labels.downloadZip}
        </button>
      ) : null}
    </IosFloatingActionBar>
  );
}
