"use client";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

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
  readonly file: File;
  readonly labels: PdfToolLabels;
  readonly onPasswordResult: (requiresPassword: boolean, isValid: boolean) => void;
  readonly password: string;
}

interface OpenedPreview {
  readonly document: PDFDocumentProxy;
  readonly pageSize: { readonly height: number; readonly width: number };
}

interface SettledPreview {
  readonly file: File;
  readonly password: string;
  readonly preview?: OpenedPreview;
}

type PreviewError = "enterPassword" | "incorrectPassword" | "unsupported";

const pageBatchSize = 24;

export function PdfPreview({
  file,
  labels,
  onPasswordResult,
  password,
}: PdfPreviewProps): React.JSX.Element {
  const [preview, setPreview] = useState<OpenedPreview>();
  const [mountedPageCount, setMountedPageCount] = useState(pageBatchSize);
  const [status, setStatus] = useState<"error" | "loading" | "ready">("loading");
  const [error, setError] = useState<PreviewError>("unsupported");
  const settledRef = useRef<SettledPreview>(undefined);

  useEffect(
    function loadPreview(): (() => void) | undefined {
      const settled = settledRef.current;
      if (settled?.file === file && settled.password === password) return undefined;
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
                ref={function watchForMorePages<SentinelType extends HTMLDivElement>(
                  sentinel: Readonly<SentinelType> | null,
                ): (() => void) | undefined {
                  if (!sentinel) return undefined;
                  const observer = new IntersectionObserver(
                    function mountNextBatch<Item extends IntersectionObserverEntry>(
                      entries: readonly Readonly<Item>[],
                    ) {
                      if (
                        entries.some(function isVisible(entry) {
                          return entry.isIntersecting;
                        })
                      )
                        setMountedPageCount(addBatch);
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

function addBatch(count: number) {
  return count + pageBatchSize;
}
