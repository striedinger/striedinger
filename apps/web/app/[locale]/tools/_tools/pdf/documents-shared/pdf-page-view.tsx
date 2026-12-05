"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

interface PdfPageViewProps {
  /** Drawn over the page in a box the page's size, such as annotations or stamps. */
  children?: ReactNode;
  className?: string;
  document: PDFDocumentProxy;
  /** Names the page for assistive technology. */
  label?: string;
  pageNumber: number;
}

/**
 * One page drawn at the width of its box and the screen's pixel density, only while it is near
 * the viewport. Pages that scroll far away give their canvas memory back.
 */
export function PdfPageView({
  children,
  className,
  document,
  label,
  pageNumber,
}: PdfPageViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [renderWidth, setRenderWidth] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(1 / Math.SQRT2);
  const [isReady, setIsReady] = useState(false);

  useEffect(function watchContainer() {
    const container = containerRef.current;
    if (!container) return;
    const intersectionObserver = new IntersectionObserver(
      function handleIntersection(entries) {
        const entry = entries.at(-1);
        if (entry) setIsNearViewport(entry.isIntersecting);
      },
      { rootMargin: "600px 0px" },
    );
    const resizeObserver = new ResizeObserver(function handleResize(entries) {
      const width = entries.at(-1)?.contentRect.width ?? 0;
      setRenderWidth(Math.ceil(width / 32) * 32);
    });
    intersectionObserver.observe(container);
    resizeObserver.observe(container);
    return function stopWatching() {
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  useEffect(function releaseCanvasOnUnmount() {
    const canvas = canvasRef.current;
    return function releaseCanvas() {
      if (!canvas) return;
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  useEffect(
    function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (!isNearViewport || renderWidth === 0) {
        canvas.width = 0;
        canvas.height = 0;
        return;
      }
      let cancelled = false;
      let cancelRender: (() => void) | undefined;

      function isCancelled() {
        return cancelled;
      }

      async function render(target: HTMLCanvasElement) {
        let page: PDFPageProxy | undefined;
        try {
          page = await document.getPage(pageNumber);
          if (isCancelled()) return;
          const naturalViewport = page.getViewport({ scale: 1 });
          setAspectRatio(naturalViewport.width / naturalViewport.height);
          const outputScale = Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({
            scale: (renderWidth * outputScale) / naturalViewport.width,
          });
          target.width = Math.floor(viewport.width);
          target.height = Math.floor(viewport.height);
          const context = target.getContext("2d", { alpha: false });
          if (!context) return;
          const renderTask = page.render({ canvas: target, canvasContext: context, viewport });
          cancelRender = function cancelPageRender() {
            renderTask.cancel();
          };
          await renderTask.promise;
          if (!isCancelled()) setIsReady(true);
        } catch {
          if (!isCancelled()) setIsReady(false);
        } finally {
          page?.cleanup();
        }
      }

      void render(canvas);
      return function cleanUpRender() {
        cancelled = true;
        cancelRender?.();
      };
    },
    [document, isNearViewport, pageNumber, renderWidth],
  );

  return (
    <div
      ref={containerRef}
      role={label ? "img" : undefined}
      aria-label={label}
      className={cn("relative w-full overflow-hidden bg-white shadow-ios-raised", className)}
      style={{ aspectRatio }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn("absolute inset-0 size-full", !isReady && "invisible")}
      />
      {isReady ? null : (
        <div className="absolute inset-0 flex items-center justify-center bg-white">
          <span className="size-6 animate-spin rounded-full border-[3px] border-black/10 border-t-black/45 motion-reduce:animate-pulse" />
        </div>
      )}
      {children === undefined ? null : <div className="absolute inset-0">{children}</div>}
    </div>
  );
}
