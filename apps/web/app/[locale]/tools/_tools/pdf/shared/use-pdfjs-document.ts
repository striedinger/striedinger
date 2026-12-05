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

/** Destroys a pdf.js document, with its cached thumbnails. */
export function destroyPdfDocument(document: PDFDocumentProxy) {
  releasePdfThumbnails(document);
  void document.loadingTask.destroy();
}

const forgottenDocuments = new FinalizationRegistry(destroyPdfDocument);

/**
 * Destroys `document` once `owner` is garbage collected, for documents a component keeps while
 * Next.js holds its page hidden, which it may later discard without running any cleanup.
 * Destroy the document directly and call `forgetPdfDocumentOwner` when it is replaced.
 */
export function destroyPdfDocumentWithOwner(owner: object, document: PDFDocumentProxy) {
  forgottenDocuments.register(owner, document, owner);
}

/** Stops destroying the documents registered for `owner` once it is collected. */
export function forgetPdfDocumentOwner(owner: object) {
  forgottenDocuments.unregister(owner);
}

/**
 * Opens decrypted PDF bytes with pdf.js and destroys the document, with its cached thumbnails,
 * when the bytes change. The document stays open while Next.js keeps the page hidden after the
 * user leaves it, so state that refers to it still works when they come back.
 */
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
      if (!bytes || openedRef.current) return;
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
