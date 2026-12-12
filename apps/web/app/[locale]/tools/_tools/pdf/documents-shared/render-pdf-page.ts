import type { PDFDocumentProxy } from "pdfjs-dist";

export interface RenderedPdfPage {
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  readonly displayHeight: number;
  readonly displayWidth: number;
  readonly scale: number;
}

export async function renderPdfPage<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  pageNumber: number,
  scale: number,
): Promise<RenderedPdfPage> {
  const page = await document.getPage(pageNumber);
  try {
    const naturalViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable in this browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return {
      canvas,
      context,
      displayHeight: naturalViewport.height,
      displayWidth: naturalViewport.width,
      scale,
    };
  } finally {
    page.cleanup();
  }
}

export function releaseCanvas<Canvas extends HTMLCanvasElement>(canvas: Readonly<Canvas>) {
  Object.assign(canvas, { width: 1, height: 1 });
}
