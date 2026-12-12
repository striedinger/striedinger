import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { hasText } from "../../../../../../lib/values";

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

declare global {
  var pdfjsWorker: { readonly WorkerMessageHandler: unknown } | undefined;
}

export async function preparePdfjsInWorker(): Promise<Partial<DocumentInitParameters>> {
  globalThis.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  return {
    BinaryDataFactory: WorkerBinaryDataFactory,
    CanvasFactory: OffscreenCanvasFactory,
    FilterFactory: NoFilterFactory,
    disableFontFace: true,
    isOffscreenCanvasSupported: true,
    useSystemFonts: false,
  };
}
