"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useState } from "react";

import { consumeResult } from "../../../../../../lib/consume-result";

export interface DisplaySize {
  readonly height: number;
  readonly width: number;
}

export function usePdfPageSizes<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType> | undefined,
) {
  const [loaded, setLoaded] = useState<{
    readonly document: PDFDocumentProxy;
    readonly sizes: readonly DisplaySize[];
  }>();

  useEffect(
    function readSizes(): (() => void) | undefined {
      if (!document) return undefined;
      let cancelled = false;
      consumeResult(
        Promise.all(
          Array.from({ length: document.numPages }, async function readSize(_, index) {
            const page = await document.getPage(index + 1);
            const viewport = page.getViewport({ scale: 1 });
            return { height: viewport.height, width: viewport.width };
          }),
        ),
        function keepSizes(sizes: readonly DisplaySize[]) {
          if (!cancelled) setLoaded({ document, sizes });
        },
      ).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [document],
  );

  return loaded && loaded.document === document ? loaded.sizes : undefined;
}
