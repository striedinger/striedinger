"use client";

import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { PdfToolLabels } from "./types";

import {
  destroyPdfDocument,
  destroyPdfDocumentWithOwner,
  forgetPdfDocumentOwner,
} from "../tools/_tools/pdf/shared/use-pdfjs-document";
import { openPdfDocument } from "./open-pdf-document";
import { PdfPreviewPage } from "./pdf-preview-page";

interface PdfPreviewProps {
  file: File;
  labels: PdfToolLabels;
  onPasswordResult: (requiresPassword: boolean, isValid: boolean) => void;
  password: string;
}

interface OpenedPreview {
  document: PDFDocumentProxy;
  /** The first page's size, which later pages show until they render with their own. */
  pageSize: { height: number; width: number };
}

interface SettledPreview {
  file: File;
  password: string;
  preview?: OpenedPreview;
}

type PreviewError = "enterPassword" | "incorrectPassword" | "unsupported";

/** Pages mount in batches as the reader nears the end, so long documents stay light. */
const pageBatchSize = 24;

/**
 * Shows every page of `file`. The open document survives while Next.js keeps the page hidden,
 * so coming back shows the same pages at the same place; it is destroyed when a new password
 * replaces it, or once the preview is garbage collected after Next.js discards the page.
 */
export function PdfPreview({ file, labels, onPasswordResult, password }: PdfPreviewProps) {
  const [preview, setPreview] = useState<OpenedPreview>();
  const [mountedPageCount, setMountedPageCount] = useState(pageBatchSize);
  const [status, setStatus] = useState<"error" | "loading" | "ready">("loading");
  const [error, setError] = useState<PreviewError>("unsupported");
  const settledRef = useRef<SettledPreview>(undefined);

  useEffect(
    function loadPreview() {
      const settled = settledRef.current;
      if (settled?.file === file && settled.password === password) return;
      settledRef.current = undefined;
      if (settled?.preview) {
        forgetPdfDocumentOwner(settled.preview);
        destroyPdfDocument(settled.preview.document);
      }
      let cancelled = false;
      let opened = false;
      let loadingTask: PDFDocumentLoadingTask | undefined;

      function isCancelled() {
        return cancelled;
      }

      async function load() {
        setStatus("loading");
        setPreview(undefined);
        setMountedPageCount(pageBatchSize);
        try {
          const [buffer] = await Promise.all([
            file.arrayBuffer(),
            import("pdfjs-dist/legacy/build/pdf.mjs"),
          ]);
          if (isCancelled()) return;
          const task = await openPdfDocument({
            data: new Uint8Array(buffer),
            password: password || undefined,
          });
          loadingTask = task;
          if (isCancelled()) {
            void task.destroy();
            return;
          }
          const loadedDocument = await task.promise;
          if (isCancelled()) return;

          const firstPage = await loadedDocument.getPage(1);
          const viewport = firstPage.getViewport({ scale: 1 });
          firstPage.cleanup();
          if (isCancelled()) return;

          const loaded: OpenedPreview = {
            document: loadedDocument,
            pageSize: { height: viewport.height, width: viewport.width },
          };
          opened = true;
          destroyPdfDocumentWithOwner(loaded, loadedDocument);
          settledRef.current = { file, password, preview: loaded };
          onPasswordResult(Boolean(password), true);
          setPreview(loaded);
          setStatus("ready");
        } catch (cause) {
          await loadingTask?.destroy();
          if (isCancelled()) return;
          settledRef.current = { file, password };
          const name = cause instanceof Error ? cause.name : "";
          const passwordError = name === "PasswordException";
          if (passwordError) {
            onPasswordResult(true, false);
            setError(password ? "incorrectPassword" : "enterPassword");
          } else {
            setError("unsupported");
          }
          setStatus("error");
        }
      }

      void load();
      return function stopLoading() {
        cancelled = true;
        if (!opened) void loadingTask?.destroy();
      };
    },
    [file, onPasswordResult, password],
  );

  const pageCount = preview?.document.numPages ?? 0;
  const visiblePageCount = Math.min(pageCount, mountedPageCount);

  return (
    <section aria-label={labels.preview} className="flex flex-col">
      <Text
        as="h2"
        className="flex items-center justify-between gap-3 px-5 pt-4 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
      >
        {labels.preview}
        {pageCount > 0 ? (
          <span className="font-normal tabular-nums">
            {pageCount} {labels.pages}
          </span>
        ) : null}
      </Text>
      <div className="relative flex min-h-96 flex-col rounded-ios-xl bg-ios-grouped-cell p-4 sm:p-6">
        {status === "ready" && preview ? (
          <div className="flex w-full flex-col items-center gap-5">
            {Array.from({ length: visiblePageCount }, function renderPage(_, index) {
              return (
                <PdfPreviewPage
                  key={index + 1}
                  document={preview.document}
                  estimatedSize={preview.pageSize}
                  pageNumber={index + 1}
                />
              );
            })}
            {visiblePageCount < pageCount ? (
              <div
                key={visiblePageCount}
                aria-hidden="true"
                className="h-px w-full"
                ref={function watchForMorePages(sentinel: HTMLDivElement | null) {
                  if (!sentinel) return;
                  const observer = new IntersectionObserver(
                    function mountNextBatch(entries) {
                      if (entries.some(isIntersecting)) setMountedPageCount(addBatch);
                    },
                    { rootMargin: "1200px 0px" },
                  );
                  observer.observe(sentinel);
                  return function stopWatching() {
                    observer.disconnect();
                  };
                }}
              />
            ) : null}
          </div>
        ) : null}
        {status === "loading" ? (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            aria-live="polite"
          >
            <span
              aria-hidden="true"
              className="size-8 animate-spin rounded-full border-[3px] border-ios-fill border-t-ios-secondary-label motion-reduce:animate-pulse"
            />
            <Text className="text-ios-subheadline text-ios-secondary-label">
              {labels.loadingPreview}
            </Text>
          </div>
        ) : null}
        {status === "error" ? (
          <Text
            role="alert"
            className="m-auto max-w-xs text-center text-ios-subheadline text-ios-red"
          >
            {labels[error]}
          </Text>
        ) : null}
      </div>
    </section>
  );
}

function isIntersecting(entry: IntersectionObserverEntry) {
  return entry.isIntersecting;
}

function addBatch(count: number) {
  return count + pageBatchSize;
}
