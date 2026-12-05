"use client";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { downloadCsv } from "./csv";

interface CsvDownloadButtonProps {
  fileName: string;
  label: string;
  rows: () => readonly (readonly (string | number)[])[];
}

/** A capsule that saves a table as a CSV file, building the rows only when tapped. */
export function CsvDownloadButton({ fileName, label, rows }: CsvDownloadButtonProps) {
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
