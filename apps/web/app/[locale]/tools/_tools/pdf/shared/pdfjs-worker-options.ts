import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

import { hasText } from "../../../../../../lib/values";

class OffscreenCanvasFactory {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
  }

  reset(canvasAndContext: { canvas: OffscreenCanvas }, width: number, height: number) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: { canvas: OffscreenCanvas | null; context: unknown }) {
    if (canvasAndContext.canvas) {
      canvasAndContext.canvas.width = 0;
      canvasAndContext.canvas.height = 0;
    }
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

interface BinaryDataUrls {
  cMapUrl?: string | null;
  standardFontDataUrl?: string | null;
  wasmUrl?: string | null;
}

class WorkerBinaryDataFactory {
  #urls: BinaryDataUrls;

  constructor(urls: BinaryDataUrls) {
    this.#urls = urls;
  }

  async fetch({ filename, kind }: { filename: string; kind: keyof BinaryDataUrls }) {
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
  var pdfjsWorker: { WorkerMessageHandler: unknown } | undefined;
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
