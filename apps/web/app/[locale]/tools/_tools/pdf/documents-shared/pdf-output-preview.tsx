"use client";

import { Text } from "@workspace/ui/components/text";

import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { PdfPageView } from "./pdf-page-view";

interface PdfOutputPreviewProps {
  bytes: Uint8Array;
  heading: string;
  /** Names each page for assistive technology, such as "Page {number}". */
  pageLabel: (pageNumber: number) => string;
  maxPages?: number;
}

/** The first pages of a finished document, so the result can be checked before downloading. */
export function PdfOutputPreview({
  bytes,
  heading,
  maxPages = 6,
  pageLabel,
}: PdfOutputPreviewProps) {
  const document = usePdfjsDocument(bytes).document;
  const pageCount = Math.min(document?.numPages ?? 0, maxPages);

  return (
    <section className="flex flex-col gap-2">
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {heading}
      </Text>
      <div className="grid grid-cols-2 gap-4 rounded-ios-xl bg-ios-grouped-cell p-4 sm:grid-cols-3">
        {document
          ? Array.from({ length: pageCount }, function renderPage(_, index) {
              return (
                <PdfPageView
                  key={index + 1}
                  document={document}
                  pageNumber={index + 1}
                  label={pageLabel(index + 1)}
                  className="rounded-ios-xs"
                />
              );
            })
          : null}
      </div>
    </section>
  );
}
