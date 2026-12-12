"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { downloadCsv } from "./csv";

interface CsvDownloadButtonProps {
  readonly fileName: string;
  readonly label: string;
  readonly rows: () => readonly (readonly (string | number)[])[];
}

export function CsvDownloadButton({
  fileName,
  label,
  rows,
}: CsvDownloadButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
      onClick={function saveCsv() {
        downloadCsv(fileName, rows());
      }}
    >
      <DownloadIcon aria-hidden="true" />
      {label}
    </button>
  );
}
