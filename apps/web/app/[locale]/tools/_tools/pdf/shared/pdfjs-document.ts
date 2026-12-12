import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { openPdfDocument } from "../../../../pdf/open-pdf-document";

export async function openPdfjsDocument<Options extends Partial<DocumentInitParameters>>(
  bytes: Readonly<Uint8Array>,
  options?: Readonly<Options>,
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
  readonly background?: string;
  readonly rotation?: number;
  readonly scale: number;
  readonly signal?: AbortSignal | undefined;
}

export async function renderPdfPage<
  PageType extends PDFPageProxy,
  Props extends RenderPdfPageOptions,
>(
  page: Readonly<PageType>,
  { background = "#ffffff", rotation = 0, scale, signal }: Readonly<Props>,
): Promise<PageCanvas> {
  signal?.throwIfAborted();
  const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const canvas: PageCanvas =
    typeof document === "undefined"
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  const renderTask = page.render({
    background: background === "transparent" ? "rgba(0,0,0,0)" : background,
    canvas: canvas,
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
