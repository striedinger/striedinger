"use client";

import { Text } from "@workspace/ui/components/text";

import type { UnlockedPdf } from "./use-unlocked-pdf";

import { PdfPasswordSection, type PdfPasswordLabels } from "./pdf-password-section";

export interface PdfOpenStatusLabels extends PdfPasswordLabels {
  opening: string;
  unreadable: string;
}

interface PdfOpenStatusProps {
  labels: PdfOpenStatusLabels;
  onUnlock: (password: string) => void;
  failed?: boolean;
  pdf: UnlockedPdf;
}

export function PdfOpenStatus({ failed = false, labels, onUnlock, pdf }: PdfOpenStatusProps) {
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
