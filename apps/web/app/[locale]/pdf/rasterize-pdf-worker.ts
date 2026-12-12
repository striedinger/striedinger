import type { PdfOperationStage } from "./types";

import { hasText } from "../../../lib/values";
import { rasterizeMessageSource } from "./rasterize-message-source";
import { rasterizePdfDocument, type RasterizePdfOptions } from "./rasterize-pdf-document";

export interface RasterizeWorkerRequest {
  readonly data: ArrayBuffer;
  readonly options: RasterizePdfOptions;
}

export type RasterizeWorkerMessage = { readonly source: typeof rasterizeMessageSource } & (
  | { readonly type: "progress"; readonly progress: number; readonly stage: PdfOperationStage }
  | { readonly type: "done"; readonly bytes: ArrayBuffer }
  | { readonly type: "error"; readonly message: string }
);

class OffscreenCanvasFactory {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
  }

  reset<Canvas extends OffscreenCanvas>(
    canvasAndContext: Readonly<{ readonly canvas: Readonly<Canvas> }>,
    width: number,
    height: number,
  ) {
    Object.assign(canvasAndContext.canvas, { width, height });
  }

  destroy<Surface extends { canvas: OffscreenCanvas | null; context: unknown }>(
    canvasAndContext: Readonly<Surface>,
  ) {
    if (canvasAndContext.canvas) {
      canvasAndContext.canvas.width = 0;
      canvasAndContext.canvas.height = 0;
    }
    Object.assign(canvasAndContext, { canvas: null, context: null });
  }
}

interface BinaryDataUrls {
  readonly cMapUrl?: string | null;
  readonly standardFontDataUrl?: string | null;
  readonly wasmUrl?: string | null;
}

class WorkerBinaryDataFactory {
  #urls: BinaryDataUrls;

  constructor(urls: BinaryDataUrls) {
    this.#urls = urls;
  }

  async fetch({
    filename,
    kind,
  }: {
    readonly filename: string;
    readonly kind: keyof BinaryDataUrls;
  }) {
    const baseUrl = this.#urls[kind];
    if (!hasText(baseUrl))
      throw new Error(`Ensure that the \`${kind}\` API parameter is provided.`);
    const url = `${baseUrl}${filename}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Unable to load data at: ${url}`);
    const isTextCMap = kind === "cMapUrl" && !url.endsWith(".bcmap");
    return isTextCMap
      ? new TextEncoder().encode(await response.text())
      : new Uint8Array(await response.arrayBuffer());
  }
}

class NoFilterFactory {
  addFilter() {
    return "none";
  }
  addHCMFilter() {
    return "none";
  }
  addAlphaFilter() {
    return "none";
  }
  addLuminosityFilter() {
    return "none";
  }
  addKnockoutFilter() {
    return "none";
  }
  addHighlightHCMFilter() {
    return "none";
  }
  addSelectionHCMFilter() {
    return "none";
  }
  addSelectionFilter() {
    return "none";
  }
  createSelectionStyle() {
    return null;
  }
  destroy() {}
}

function post(
  message: DistributiveOmit<RasterizeWorkerMessage, "source">,
  buffer?: Readonly<ArrayBuffer>,
) {
  self.postMessage({ ...message, source: rasterizeMessageSource }, buffer ? [buffer] : []);
}

type DistributiveOmit<Value, Key extends PropertyKey> = Value extends unknown
  ? Omit<Value, Key>
  : never;

declare global {
  var pdfjsWorker: { readonly WorkerMessageHandler: unknown } | undefined;
}

self.addEventListener(
  "message",
  function handleRasterizeRequest(event: { readonly data: RasterizeWorkerRequest }) {
    void rasterizeInWorker(event.data);
  },
);

async function rasterizeInWorker(request: RasterizeWorkerRequest) {
  try {
    globalThis.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
    const bytes = await rasterizePdfDocument<OffscreenCanvas>(
      new Uint8Array(request.data),
      request.options,
      {
        createCanvas(width, height) {
          return new OffscreenCanvas(width, height);
        },
        documentOptions: {
          BinaryDataFactory: WorkerBinaryDataFactory,
          CanvasFactory: OffscreenCanvasFactory,
          FilterFactory: NoFilterFactory,
          disableFontFace: true,
          isOffscreenCanvasSupported: true,
          useSystemFonts: false,
        },
        encodeJpeg<CanvasType extends OffscreenCanvas>(
          canvas: Readonly<CanvasType>,
          quality: number,
        ) {
          return canvas.convertToBlob({ type: "image/jpeg", quality });
        },
      },
      function reportProgress(progress, stage) {
        post({ type: "progress", progress, stage });
      },
    );
    post({ type: "done", bytes }, bytes);
  } catch (error) {
    post({
      type: "error",
      message: error instanceof Error ? error.message : "The PDF could not be processed.",
    });
  }
}

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
