"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { PdfPageThumbnail } from "../shared/pdf-page-thumbnail";

interface SplitPartRowProps {
  detail: string;
  disabled: boolean;
  document: PDFDocumentProxy;
  firstPage: number;
  onSave: () => void;
  saveLabel: string;
  title: string;
}

/** One file a split will produce, with its first page and a button that saves it alone. */
export function SplitPartRow({
  detail,
  disabled,
  document,
  firstPage,
  onSave,
  saveLabel,
  title,
}: SplitPartRowProps) {
  return (
    <li className="relative flex min-h-16 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-18 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <PdfPageThumbnail
        alt=""
        className="w-11 shrink-0"
        document={document}
        pageNumber={firstPage}
        width={88}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <Text as="span" numberOfLines={1} className="text-ios-body text-ios-label">
          {title}
        </Text>
        <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {detail}
        </Text>
      </span>
      <button type="button" disabled={disabled} className={iosChipButtonClassName} onClick={onSave}>
        {saveLabel}
      </button>
    </li>
  );
}
