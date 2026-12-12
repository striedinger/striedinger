"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { UnlockedPdf } from "./use-unlocked-pdf";

import { PdfPasswordSection, type PdfPasswordLabels } from "./pdf-password-section";

export interface PdfOpenStatusLabels extends PdfPasswordLabels {
  readonly opening: string;
  readonly unreadable: string;
}

interface PdfOpenStatusProps {
  readonly labels: PdfOpenStatusLabels;
  readonly onUnlock: (password: string) => void;
  readonly failed?: boolean;
  readonly pdf: UnlockedPdf;
}

export function PdfOpenStatus({
  failed = false,
  labels,
  onUnlock,
  pdf,
}: PdfOpenStatusProps): React.JSX.Element | null {
  if (pdf.status === "locked") {
    return <PdfPasswordSection incorrect={pdf.incorrect} labels={labels} onUnlock={onUnlock} />;
  }
  if (pdf.status === "error" || failed) {
    return (
      <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
        {labels.unreadable}
      </Text>
    );
  }
  if (pdf.status === "reading") {
    return (
      <div className="flex items-center justify-center gap-3 py-10" aria-live="polite">
        <span
          aria-hidden="true"
          className="size-6 animate-spin rounded-full border-[3px] border-ios-fill border-t-ios-secondary-label motion-reduce:animate-pulse"
        />
        <Text className="text-ios-subheadline text-ios-secondary-label">{labels.opening}</Text>
      </div>
    );
  }
  return null;
}
