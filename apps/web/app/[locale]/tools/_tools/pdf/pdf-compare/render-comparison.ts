import type { PDFDocumentProxy } from "pdfjs-dist";

import { releaseCanvas, renderPdfPage } from "../documents-shared/render-pdf-page";
import { diffPixels } from "./pixel-diff";

/** Two renders of the same pixel size, white where a page is missing or shorter. */
export interface RenderedPair {
  first: ImageData;
  height: number;
  second: ImageData;
  width: number;
}

async function renderPixels(document: PDFDocumentProxy, pageIndex: number, width: number) {
  const page = await document.getPage(pageIndex + 1);
  const pageWidth = page.getViewport({ scale: 1 }).width;
  page.cleanup();
  return renderPdfPage(document, pageIndex + 1, width / pageWidth);
}

function padTo(source: HTMLCanvasElement | undefined, width: number, height: number) {
  const canvas = window.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable in this browser.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  if (source) context.drawImage(source, 0, 0);
  const data = context.getImageData(0, 0, width, height);
  releaseCanvas(canvas);
  return data;
}

/** Renders a page from each document at the same width, for comparing pixels. */
export async function renderPair(
  firstDocument: PDFDocumentProxy,
  firstIndex: number | null,
  secondDocument: PDFDocumentProxy,
  secondIndex: number | null,
  width: number,
): Promise<RenderedPair> {
  const first =
    firstIndex === null ? undefined : await renderPixels(firstDocument, firstIndex, width);
  const second =
    secondIndex === null ? undefined : await renderPixels(secondDocument, secondIndex, width);
  const height = Math.max(first?.canvas.height ?? 1, second?.canvas.height ?? 1);
  try {
    return {
      first: padTo(first?.canvas, width, height),
      height,
      second: padTo(second?.canvas, width, height),
      width,
    };
  } finally {
    if (first) releaseCanvas(first.canvas);
    if (second) releaseCanvas(second.canvas);
  }
}

/** The share of pixels that differ between two aligned pages, from 0 to 1. */
export async function scorePair(
  firstDocument: PDFDocumentProxy,
  firstIndex: number | null,
  secondDocument: PDFDocumentProxy,
  secondIndex: number | null,
) {
  if (firstIndex === null || secondIndex === null) return 1;
  const pair = await renderPair(firstDocument, firstIndex, secondDocument, secondIndex, 240);
  return diffPixels(pair.first.data, pair.second.data).ratio;
}

/** A page's text in reading order, with line breaks where pdf.js reports them. */
export async function readPageText(document: PDFDocumentProxy, pageIndex: number | null) {
  if (pageIndex === null) return "";
  const page = await document.getPage(pageIndex + 1);
  try {
    const content = await page.getTextContent();
    return content.items
      .map(function readItem(item) {
        if (!("str" in item)) return "";
        return item.hasEOL ? `${item.str}\n` : item.str;
      })
      .join("")
      .replaceAll(/[ \t]+/g, " ")
      .trim();
  } finally {
    page.cleanup();
  }
}
