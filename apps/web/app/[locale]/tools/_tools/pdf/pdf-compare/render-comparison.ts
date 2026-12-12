import type { PDFDocumentProxy } from "pdfjs-dist";

import type { ReadonlyValue } from "../../../../../../lib/values";

import { releaseCanvas, renderPdfPage } from "../documents-shared/render-pdf-page";
import { diffPixels } from "./pixel-diff";

export interface RenderedPair {
  readonly first: ImageData;
  readonly height: number;
  readonly second: ImageData;
  readonly width: number;
}

async function renderPixels<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  pageIndex: number,
  width: number,
) {
  const page = await document.getPage(pageIndex + 1);
  const pageWidth = page.getViewport({ scale: 1 }).width;
  page.cleanup();
  return renderPdfPage(document, pageIndex + 1, width / pageWidth);
}

function padTo<SourceType extends HTMLCanvasElement>(
  source: Readonly<SourceType> | undefined,
  width: number,
  height: number,
) {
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

export async function renderPair<
  FirstDocumentType extends PDFDocumentProxy,
  SecondDocumentType extends PDFDocumentProxy,
>(
  firstDocument: Readonly<FirstDocumentType>,
  firstIndex: number | null,
  secondDocument: Readonly<SecondDocumentType>,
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

export async function scorePair<
  FirstDocumentType extends PDFDocumentProxy,
  SecondDocumentType extends PDFDocumentProxy,
>(
  firstDocument: Readonly<FirstDocumentType>,
  firstIndex: number | null,
  secondDocument: Readonly<SecondDocumentType>,
  secondIndex: number | null,
) {
  if (firstIndex === null || secondIndex === null) return 1;
  const pair = await renderPair(firstDocument, firstIndex, secondDocument, secondIndex, 240);
  return diffPixels(pair.first.data, pair.second.data).ratio;
}

export async function readPageText<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  pageIndex: number | null,
) {
  if (pageIndex === null) return "";
  const page = await document.getPage(pageIndex + 1);
  try {
    const content = await page.getTextContent();
    return content.items
      .map(function readItem<ItemType extends (typeof content.items)[number]>(
        item: ReadonlyValue<ItemType>,
      ) {
        if (!("str" in item)) return "";
        return item.hasEOL ? `${item.str}\n` : item.str;
      })
      .join("")
      .replaceAll(/[ \t]+/gu, " ")
      .trim();
  } finally {
    page.cleanup();
  }
}
