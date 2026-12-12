"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { consumeResult } from "../../../../../../lib/consume-result";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { copyPngToClipboard, svgToPngBlob } from "./svg-to-png";

interface ImageExportLabels {
  readonly cannotCopy: string;
  readonly copyImage: string;
  readonly downloadPng: string;
  readonly downloadSvg: string;
  readonly imageCopied: string;
}

interface ImageExportActionsProps {
  readonly fileBaseName: string;
  readonly labels: ImageExportLabels;
  readonly pngHeight: number;
  readonly pngWidth: number;
  readonly svg: string;
}

export function ImageExportActions({
  fileBaseName,
  labels,
  pngHeight,
  pngWidth,
  svg,
}: ImageExportActionsProps): React.JSX.Element {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className={iosFilledButtonClassName}
          onClick={function downloadPng() {
            void consumeResult(svgToPngBlob(svg, pngWidth, pngHeight), function savePng(blob) {
              downloadBlob(blob, `${fileBaseName}.png`);
            });
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {labels.downloadPng}
        </button>
        <button
          type="button"
          className={cn(iosFilledButtonClassName, "bg-ios-fill text-ios-tint shadow-none")}
          onClick={function downloadSvg() {
            downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${fileBaseName}.svg`);
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {labels.downloadSvg}
        </button>
      </div>
      <button
        type="button"
        className={cn(iosChipButtonClassName, "self-center")}
        onClick={function copyImage() {
          void consumeResult(
            copyPngToClipboard(svgToPngBlob(svg, pngWidth, pngHeight)),
            function reportCopy(copied) {
              setCopyState(copied ? "copied" : "failed");
            },
          );
        }}
      >
        <span aria-live="polite">
          {copyState === "copied" ? labels.imageCopied : labels.copyImage}
        </span>
      </button>
      {copyState === "failed" ? (
        <Text role="alert" className="text-center text-ios-footnote text-ios-red">
          {labels.cannotCopy}
        </Text>
      ) : null}
    </div>
  );
}
