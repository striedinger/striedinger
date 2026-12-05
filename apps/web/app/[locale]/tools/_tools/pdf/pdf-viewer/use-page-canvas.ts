"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { RefObject } from "react";

import { useEffect, useState } from "react";

/** Keeps each canvas under this many pixels, which iOS Safari caps per canvas. */
const maximumCanvasPixels = 16_000_000;

/**
 * Draws a page into a canvas at `scale` CSS pixels per point, sharpened for the screen's pixel
 * density, and redraws when the page or scale changes. Returns whether the drawing is current.
 */
export function usePageCanvas(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  document: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
) {
  const [renderedKey, setRenderedKey] = useState("");
  const key = `${pageNumber}@${scale}`;

  useEffect(
    function drawPage() {
      let cancelled = false;
      let cancelRender: (() => void) | undefined;
      let page: PDFPageProxy | undefined;
      function isCancelled() {
        return cancelled;
      }
      async function draw() {
        page = await document.getPage(pageNumber);
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d", { alpha: false });
        if (cancelled || !canvas || !context) return;
        const viewport = page.getViewport({ scale });
        const density = Math.min(
          window.devicePixelRatio || 1,
          2,
          Math.sqrt(maximumCanvasPixels / Math.max(1, viewport.width * viewport.height)),
        );
        canvas.width = Math.max(1, Math.floor(viewport.width * density));
        canvas.height = Math.max(1, Math.floor(viewport.height * density));
        const task = page.render({
          canvas,
          canvasContext: context,
          transform: density === 1 ? undefined : [density, 0, 0, density, 0, 0],
          viewport,
        });
        cancelRender = function cancel() {
          task.cancel();
        };
        await task.promise;
        if (!isCancelled()) setRenderedKey(`${pageNumber}@${scale}`);
      }
      draw().catch(function ignoreCancelledRender() {
        return undefined;
      });
      return function stopDrawing() {
        cancelled = true;
        cancelRender?.();
        page?.cleanup();
      };
    },
    [canvasRef, document, pageNumber, scale],
  );

  useEffect(
    function releaseCanvasOnUnmount() {
      const canvas = canvasRef.current;
      return function releaseCanvas() {
        if (!canvas) return;
        canvas.width = 0;
        canvas.height = 0;
      };
    },
    [canvasRef],
  );

  return renderedKey === key;
}
