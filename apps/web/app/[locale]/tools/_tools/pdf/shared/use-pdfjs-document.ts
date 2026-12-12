"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useEffect, useRef, useState } from "react";

import { releasePdfThumbnails } from "./pdf-thumbnails";
import { openPdfjsDocument } from "./pdfjs-document";

interface OpenedPdf {
  readonly bytes: Readonly<Uint8Array>;
  readonly document?: PDFDocumentProxy;
  readonly failed: boolean;
}

export function destroyPdfDocument<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
) {
  releasePdfThumbnails(document);
  void document.loadingTask.destroy();
}

const forgottenDocuments = new FinalizationRegistry<PDFDocumentProxy>(destroyPdfDocument);

export function destroyPdfDocumentWithOwner<DocumentType extends PDFDocumentProxy>(
  owner: object,
  document: Readonly<DocumentType>,
) {
  forgottenDocuments.register(owner, document, owner);
}

export function forgetPdfDocumentOwner(owner: object) {
  forgottenDocuments.unregister(owner);
}

export function usePdfjsDocument(bytes: Readonly<Uint8Array | undefined>) {
  const [opened, setOpened] = useState<OpenedPdf>();
  const openedRef = useRef<OpenedPdf>(undefined);

  useEffect(
    function openDocument(): (() => void) | undefined {
      const previous = openedRef.current;
      if (previous && previous.bytes !== bytes) {
        openedRef.current = undefined;
        forgetPdfDocumentOwner(previous);
        if (previous.document) destroyPdfDocument(previous.document);
      }
      if (!bytes || openedRef.current) return undefined;
      let cancelled = false;
      async function open(source: Readonly<Uint8Array>) {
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
