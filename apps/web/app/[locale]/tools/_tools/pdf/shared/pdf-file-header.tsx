"use client";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { isPdfFile } from "./read-pdf-bytes";

interface PdfFileHeaderProps {
  /** The button that replaces the file, usually "Choose Another". */
  chooseLabel: string;
  /** Shown after the file size, such as the page count. */
  detail?: string | undefined;
  file: File;
  onFile: (file: File) => void;
}

/** The chosen PDF's name and size, with a button that swaps it for another PDF. */
export function PdfFileHeader({ chooseLabel, detail, file, onFile }: PdfFileHeaderProps) {
  return (
    <IosListSection className="px-0">
      <li className="flex min-h-16 items-center gap-3 px-4 py-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-ios-md bg-ios-red text-white [&_svg]:size-5"
        >
          <DocIcon />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text
            as="span"
            numberOfLines={1}
            title={file.name}
            className="text-ios-body text-ios-label"
          >
            {file.name}
          </Text>
          <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
            {detail ? `${formatBytes(file.size)} · ${detail}` : formatBytes(file.size)}
          </Text>
        </span>
        <ToolFileButton
          accept=".pdf,application/pdf"
          label={chooseLabel}
          onFiles={function replaceFile(files) {
            const pdf = files.find(isPdfFile);
            if (pdf) onFile(pdf);
          }}
        />
      </li>
    </IosListSection>
  );
}
