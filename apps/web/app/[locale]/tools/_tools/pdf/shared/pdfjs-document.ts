import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { openPdfDocument } from "../../../../pdf/open-pdf-document";

export async function openPdfjsDocument(
  bytes: Uint8Array,
  options: Partial<DocumentInitParameters> = {},
): Promise<PDFDocumentProxy> {
  const loadingTask = await openPdfDocument({ ...options, data: bytes.slice() });
  try {
    return await loadingTask.promise;
  } catch (error) {
    await loadingTask.destroy();
    throw error;
  }
}

type PageCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface RenderPdfPageOptions {
  background?: string;
  rotation?: number;
  scale: number;
  signal?: AbortSignal | undefined;
}

export async function renderPdfPage(
  page: PDFPageProxy,
  { background = "#ffffff", rotation = 0, scale, signal }: RenderPdfPageOptions,
): Promise<PageCanvas> {
  signal?.throwIfAborted();
  const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const canvas: PageCanvas =
    typeof document === "undefined"
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  const renderTask = page.render({
    background: background === "transparent" ? "rgba(0,0,0,0)" : background,
    canvas: canvas as HTMLCanvasElement,
    canvasContext: context,
    viewport,
  });
  function cancelRender() {
    renderTask.cancel();
  }
  signal?.addEventListener("abort", cancelRender, { once: true });
  try {
    await renderTask.promise;
    return canvas;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancelRender);
  }
}
