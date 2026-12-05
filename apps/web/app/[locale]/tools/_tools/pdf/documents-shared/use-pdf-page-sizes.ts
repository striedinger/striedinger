"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useState } from "react";

/** A page's size as displayed (after its rotation), in points. */
export interface DisplaySize {
  height: number;
  width: number;
}

/** The displayed size of every page of a pdf.js document, read once per document. */
export function usePdfPageSizes(document: PDFDocumentProxy | undefined) {
  const [loaded, setLoaded] = useState<{ document: PDFDocumentProxy; sizes: DisplaySize[] }>();

  useEffect(
    function readSizes() {
      if (!document) return;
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
