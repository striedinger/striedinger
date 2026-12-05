import type { DocumentInitParameters } from "pdfjs-dist/types/src/display/api";

/** pdf.js draws its intermediate canvases (patterns, masks) on OffscreenCanvas. */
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

/** Loads font, character map, and decoder data with fetch; the default reads `document`. */
class WorkerBinaryDataFactory {
  #urls: BinaryDataUrls;

  constructor(urls: BinaryDataUrls) {
    this.#urls = urls;
  }

  async fetch({ filename, kind }: { filename: string; kind: keyof BinaryDataUrls }) {
    const baseUrl = this.#urls[kind];
    if (!baseUrl) throw new Error(`Ensure that the \`${kind}\` API parameter is provided.`);
    const url = `${baseUrl}${filename}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Unable to load data at: ${url}`);
    const isTextCMap = kind === "cMapUrl" && !url.endsWith(".bcmap");
    return isTextCMap
      ? new TextEncoder().encode(await response.text())
      : new Uint8Array(await response.arrayBuffer());
  }
}

/** SVG filters need a DOM; without them pdf.js renders the few affected images unfiltered. */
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

/**
 * Prepares pdf.js to run inside a Web Worker, where it has no DOM and cannot start a nested
 * worker, and returns the document options that draw on OffscreenCanvas. Pass them to
 * `openPdfjsDocument` in the worker.
 */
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
