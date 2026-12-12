"use client";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

interface PdfPreviewPageProps {
  readonly document: PDFDocumentProxy;
  readonly estimatedSize: { readonly height: number; readonly width: number };
  readonly pageNumber: number;
}

export function PdfPreviewPage<Props extends PdfPreviewPageProps>({
  document,
  estimatedSize,
  pageNumber,
}: Readonly<Props>): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawnRef = useRef<{ readonly document: PDFDocumentProxy; readonly pageNumber: number }>(
    undefined,
  );
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [size, setSize] = useState<PdfPreviewPageProps["estimatedSize"]>(estimatedSize);
  const [status, setStatus] = useState<"idle" | "loading" | "ready">("idle");

  useEffect(function watchVisibility(): (() => void) | undefined {
    const container = containerRef.current;
    if (!container) return undefined;
    const observer = new IntersectionObserver(
      function handleIntersection<Item extends IntersectionObserverEntry>(
        entries: readonly Readonly<Item>[],
      ) {
        const entry = entries.at(-1);
        if (entry) setIsNearViewport(entry.isIntersecting);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(container);
    return function stopWatching() {
      observer.disconnect();
    };
  }, []);

  useEffect(
    function renderPage(): (() => void) | undefined {
      const canvas = canvasRef.current;
      if (!isNearViewport) {
        drawnRef.current = undefined;
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        return undefined;
      }
      const drawn = drawnRef.current;
      if (drawn?.document === document && drawn.pageNumber === pageNumber) return undefined;
      drawnRef.current = undefined;
      let cancelled = false;
      let cancelRender: (() => void) | undefined;

      function isCancelled() {
        return cancelled;
      }

      async function render() {
        setStatus("loading");
        let page: PDFPageProxy | undefined;
        try {
          page = await document.getPage(pageNumber);
          const container = containerRef.current;
          const context = canvas?.getContext("2d", { alpha: false });
          if (!container || !canvas || !context || isCancelled()) return;

          const naturalViewport = page.getViewport({ scale: 1 });
          setSize({ height: naturalViewport.height, width: naturalViewport.width });
          const displayWidth = Math.min(naturalViewport.width, container.clientWidth);
          const viewport = page.getViewport({ scale: displayWidth / naturalViewport.width });
          const outputScale = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          const renderTask = page.render({
            canvas,
            canvasContext: context,
            transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
            viewport,
          });
          cancelRender = function cancelPageRender() {
            renderTask.cancel();
          };
          await renderTask.promise;
          if (isCancelled()) return;
          drawnRef.current = { document, pageNumber };
          setStatus("ready");
        } catch {
          if (!isCancelled()) setStatus("idle");
        } finally {
          page?.cleanup();
        }
      }

      void render();
      return function cleanUpRender() {
        cancelled = true;
        cancelRender?.();
      };
    },
    [document, isNearViewport, pageNumber],
  );

  const isShowing = status === "ready" && isNearViewport;

  return (
    <div
      ref={containerRef}
      className="relative w-full shrink-0 overflow-hidden rounded-ios-xs bg-white shadow-ios-raised [content-visibility:auto]"
      style={{ aspectRatio: `${size.width} / ${size.height}`, maxWidth: size.width }}
    >
      <canvas ref={canvasRef} className={isShowing ? "size-full" : "invisible size-full"} />
      {isShowing ? null : (
        <div className="absolute inset-0 flex items-center justify-center bg-white">
          <span className="size-7 animate-spin rounded-full border-[3px] border-black/10 border-t-black/45 motion-reduce:animate-pulse" />
        </div>
      )}
      <Text
        as="span"
        className="absolute right-2 bottom-2 rounded-full bg-black/55 px-2.5 py-0.5 text-ios-caption1 font-medium text-white tabular-nums"
      >
        {pageNumber}
      </Text>
    </div>
  );
}
