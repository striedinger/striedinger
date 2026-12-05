import type { PDFDocumentProxy } from "pdfjs-dist";

import { PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";

import type { ViewRect } from "./redaction-geometry";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import { releaseCanvas, renderPdfPage } from "../documents-shared/render-pdf-page";
import { replacePageWithImage } from "../documents-shared/replace-page-with-image";
import { openPdfjsDocument } from "../shared/pdfjs-document";
import { findTextMatches, toCanvasRect } from "./redaction-geometry";

export interface RedactionOptions {
  dpi: number;
  stripMetadata: boolean;
}

/**
 * Burns black boxes into every page that has one by replacing the page with an image of itself,
 * so the text, vectors, and annotations under the boxes are gone from the file. Pages without
 * boxes stay as they were. Form fields on replaced pages are removed with them.
 */
export async function applyRedactions(
  bytes: Uint8Array,
  source: PDFDocumentProxy,
  boxesByPage: ReadonlyMap<number, readonly ViewRect[]>,
  options: RedactionOptions,
  onProgress?: (done: number, total: number) => void,
) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const pageIndexes = [...boxesByPage.keys()].toSorted(function compareIndexes(left, right) {
    return left - right;
  });
  removeFieldsOnPages(document, pageIndexes);
  const scale = options.dpi / 72;
  for (const [done, pageIndex] of pageIndexes.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- One page at a time bounds canvas memory.
    const rendered = await renderPdfPage(source, pageIndex + 1, scale);
    try {
      rendered.context.fillStyle = "#000000";
      for (const box of boxesByPage.get(pageIndex) ?? []) {
        const rect = toCanvasRect(box, scale, rendered.canvas.width, rendered.canvas.height);
        rendered.context.fillRect(rect.left, rect.top, rect.width, rect.height);
      }
      // oxlint-disable-next-line no-await-in-loop -- The page is encoded before its canvas is released.
      const image = await canvasToBlob(rendered.canvas, "image/jpeg", 0.92);
      // oxlint-disable-next-line no-await-in-loop -- The page is encoded before its canvas is released.
      const imageBytes = new Uint8Array(await image.arrayBuffer());
      // oxlint-disable-next-line no-await-in-loop -- Pages are replaced in order.
      await replacePageWithImage(
        document,
        pageIndex,
        { bytes: imageBytes, type: "image/jpeg" },
        { height: rendered.displayHeight, width: rendered.displayWidth },
      );
    } finally {
      releaseCanvas(rendered.canvas);
    }
    onProgress?.(done + 1, pageIndexes.length);
  }
  if (options.stripMetadata) stripMetadata(document);
  return document.save();
}

function removeFieldsOnPages(document: PDFDocument, pageIndexes: readonly number[]) {
  const pages = document.getPages();
  const widgetRefs = new Set<string>();
  for (const pageIndex of pageIndexes) {
    const annots = pages[pageIndex]?.node.Annots();
    if (!annots) continue;
    for (let index = 0; index < annots.size(); index += 1) {
      const entry = annots.get(index);
      if (entry instanceof PDFRef) widgetRefs.add(entry.toString());
    }
  }
  if (widgetRefs.size === 0) return;
  const form = document.getForm();
  for (const field of form.getFields()) {
    const onRedactedPage = field.acroField.getWidgets().some(function isOnRedactedPage(widget) {
      const reference = document.context.getObjectRef(widget.dict);
      return reference ? widgetRefs.has(reference.toString()) : false;
    });
    if (onRedactedPage) form.removeField(field);
  }
}

function stripMetadata(document: PDFDocument) {
  document.setTitle("");
  document.setAuthor("");
  document.setSubject("");
  document.setKeywords([]);
  document.setCreator("");
  document.setProducer("");
  document.catalog.delete(PDFName.of("Metadata"));
  const info = document.context.lookup(document.context.trailerInfo.Info);
  if (info instanceof PDFDict) {
    for (const key of info.keys()) info.delete(key);
  }
}

/** Counts how often each search still matches anywhere in a finished document. */
export async function countRemainingMatches(bytes: Uint8Array, patterns: readonly RegExp[]) {
  if (patterns.length === 0) return 0;
  const document = await openPdfjsDocument(bytes);
  try {
    let remaining = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      // oxlint-disable-next-line no-await-in-loop -- Pages are read one at a time.
      const page = await document.getPage(pageNumber);
      // oxlint-disable-next-line no-await-in-loop -- Pages are read one at a time.
      const content = await page.getTextContent();
      const items = content.items.flatMap(function keepText(item) {
        return "str" in item ? [item] : [];
      });
      for (const pattern of patterns) remaining += findTextMatches(items, pattern).length;
      page.cleanup();
    }
    return remaining;
  } finally {
    await document.loadingTask.destroy();
  }
}
