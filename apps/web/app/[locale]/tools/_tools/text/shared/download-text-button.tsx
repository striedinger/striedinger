"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { downloadBlob } from "../../../../../../lib/download-blob";

interface DownloadTextButtonProps {
  readonly filename: string;
  readonly label: string;
  readonly type?: string;
  readonly value: string;
}

export function DownloadTextButton({
  filename,
  label,
  type = "text/plain",
  value,
}: DownloadTextButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      disabled={!value}
      className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
      onClick={function download() {
        downloadBlob(new Blob([value], { type: `${type};charset=utf-8` }), filename);
      }}
    >
      <DownloadIcon aria-hidden="true" />
      {label}
    </button>
  );
}
