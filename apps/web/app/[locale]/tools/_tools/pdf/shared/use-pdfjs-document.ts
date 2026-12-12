"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useRef, useState } from "react";

import { releasePdfThumbnails } from "./pdf-thumbnails";
import { openPdfjsDocument } from "./pdfjs-document";

interface OpenedPdf {
  bytes: Uint8Array;
  document?: PDFDocumentProxy;
  failed: boolean;
}

export function destroyPdfDocument(document: PDFDocumentProxy) {
  releasePdfThumbnails(document);
  void document.loadingTask.destroy();
}

const forgottenDocuments = new FinalizationRegistry(destroyPdfDocument);

export function destroyPdfDocumentWithOwner(owner: object, document: PDFDocumentProxy) {
  forgottenDocuments.register(owner, document, owner);
}

export function forgetPdfDocumentOwner(owner: object) {
  forgottenDocuments.unregister(owner);
}

export function usePdfjsDocument(bytes: Uint8Array | undefined) {
  const [opened, setOpened] = useState<OpenedPdf>();
  const openedRef = useRef<OpenedPdf>(undefined);

  useEffect(
    function openDocument() {
      const previous = openedRef.current;
      if (previous && previous.bytes !== bytes) {
        openedRef.current = undefined;
        forgetPdfDocumentOwner(previous);
        if (previous.document) destroyPdfDocument(previous.document);
      }
      if (!bytes || openedRef.current) return undefined;
      let cancelled = false;
      async function open(source: Uint8Array) {
        let next: OpenedPdf;
        try {
          const document = await openPdfjsDocument(source);
          if (cancelled) {
            destroyPdfDocument(document);
            return;
          }
          next = { bytes: source, document, failed: false };
          destroyPdfDocumentWithOwner(next, document);
        } catch {
          if (cancelled) return;
          next = { bytes: source, failed: true };
        }
        openedRef.current = next;
        setOpened(next);
      }
      void open(bytes);
      return function ignoreOpening() {
        cancelled = true;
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
