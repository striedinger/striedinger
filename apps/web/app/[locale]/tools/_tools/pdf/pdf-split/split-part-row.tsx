"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { PdfPageThumbnail } from "../shared/pdf-page-thumbnail";

interface SplitPartRowProps {
  readonly detail: string;
  readonly disabled: boolean;
  readonly document: PDFDocumentProxy;
  readonly firstPage: number;
  readonly onSave: () => void;
  readonly saveLabel: string;
  readonly title: string;
}

export function SplitPartRow<Props extends SplitPartRowProps>({
  detail,
  disabled,
  document,
  firstPage,
  onSave,
  saveLabel,
  title,
}: Readonly<Props>): React.JSX.Element {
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
