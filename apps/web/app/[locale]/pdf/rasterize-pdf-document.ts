import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import type { PdfOperationStage } from "./types";

import { processBatch, range } from "../../../lib/batch";
import { openPdfDocument } from "./open-pdf-document";

export interface RasterizePdfOptions {
  readonly password?: string | undefined;
  readonly quality: number;
}

export type RasterizeProgressCallback = (progress: number, stage: PdfOperationStage) => void;

type PageCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface RasterizeEnvironment<Canvas extends PageCanvas> {
  readonly createCanvas: (width: number, height: number) => Canvas;
  readonly documentOptions?: Partial<DocumentInitParameters>;
  readonly encodeJpeg: (canvas: Canvas, quality: number) => Promise<Blob>;
}

export async function rasterizePdfDocument<
  Canvas extends PageCanvas,
  Environment extends RasterizeEnvironment<Canvas> = RasterizeEnvironment<Canvas>,
>(
  data: Readonly<Uint8Array>,
  options: RasterizePdfOptions,
  environment: Readonly<Environment>,
  onProgress?: RasterizeProgressCallback,
): Promise<ArrayBuffer> {
  onProgress?.(8, "preparing");
  const [{ PDFDocument }, loadingTask] = await Promise.all([
    import("pdf-lib"),
    openPdfDocument({
      ...environment.documentOptions,
      data,
      password: options.password === "" ? undefined : options.password,
    }),
  ]);
  try {
    const input = await loadingTask.promise;
    const output = await PDFDocument.create();
    const targetDpi = Math.round(84 + options.quality * 72);
    onProgress?.(20, "decoding");

    for await (const pageNumber of processBatch(range(1, input.numPages + 1))) {
      const page = await input.getPage(pageNumber);
      const naturalViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: targetDpi / 72 });
      const canvas = environment.createCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Canvas is unavailable in this browser.");

      try {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas: canvas, canvasContext: context, viewport }).promise;
        const jpeg = await environment.encodeJpeg(canvas, options.quality);
        const embeddedPage = await output.embedJpg(await jpeg.arrayBuffer());
        const outputPage = output.addPage([naturalViewport.width, naturalViewport.height]);
        outputPage.drawImage(embeddedPage, {
          height: naturalViewport.height,
          width: naturalViewport.width,
          x: 0,
          y: 0,
        });
        onProgress?.(20 + Math.round((pageNumber / input.numPages) * 70), "compressing");
      } finally {
        page.cleanup();
        canvas.width = 1;
        canvas.height = 1;
      }
    }

    const bytes = await output.save({ useObjectStreams: true });
    return bytes.slice().buffer;
  } finally {
    await loadingTask.destroy();
  }
}
