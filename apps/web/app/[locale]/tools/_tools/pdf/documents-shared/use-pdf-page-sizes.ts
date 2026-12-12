"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useState } from "react";

export interface DisplaySize {
  height: number;
  width: number;
}

export function usePdfPageSizes(document: PDFDocumentProxy | undefined) {
  const [loaded, setLoaded] = useState<{ document: PDFDocumentProxy; sizes: DisplaySize[] }>();

  useEffect(
    function readSizes() {
      if (!document) return undefined;
      let cancelled = false;
      Promise.all(
        Array.from({ length: document.numPages }, async function readSize(_, index) {
          const page = await document.getPage(index + 1);
          const viewport = page.getViewport({ scale: 1 });
          return { height: viewport.height, width: viewport.width };
        }),
      )
        .then(function keepSizes(sizes) {
          if (!cancelled) setLoaded({ document, sizes });
          return undefined;
        })
        .catch(function ignoreFailure() {
          return undefined;
        });
      return function cancel() {
        cancelled = true;
      };
    },
    [document],
  );

  return loaded && loaded.document === document ? loaded.sizes : undefined;
}
