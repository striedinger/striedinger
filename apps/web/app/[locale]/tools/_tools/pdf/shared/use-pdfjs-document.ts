"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useState } from "react";

import { releasePdfThumbnails } from "./pdf-thumbnails";
import { openPdfjsDocument } from "./pdfjs-document";

/**
 * Opens decrypted PDF bytes with pdf.js for as long as the component shows them, and destroys
 * the document, with its cached thumbnails, when the bytes change or the component unmounts.
 */
export function usePdfjsDocument(bytes: Uint8Array | undefined) {
  const [opened, setOpened] = useState<{
    bytes: Uint8Array;
    document?: PDFDocumentProxy;
    failed: boolean;
  }>();

  useEffect(
    function openDocument() {
      if (!bytes) return;
      let cancelled = false;
      let openedDocument: PDFDocumentProxy | undefined;
      async function open(source: Uint8Array) {
        try {
          const document = await openPdfjsDocument(source);
          if (cancelled) {
            void document.loadingTask.destroy();
            return;
          }
          openedDocument = document;
          setOpened({ bytes: source, document, failed: false });
        } catch {
          if (!cancelled) setOpened({ bytes: source, failed: true });
        }
      }
      void open(bytes);
      return function closeDocument() {
        cancelled = true;
        if (openedDocument) {
          releasePdfThumbnails(openedDocument);
          void openedDocument.loadingTask.destroy();
        }
      };
    },
    [bytes],
  );

  const isCurrent = opened !== undefined && opened.bytes === bytes;
  return {
    document: isCurrent ? opened.document : undefined,
    failed: isCurrent && opened.failed,
  };
}
