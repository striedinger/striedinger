import type { PDFDocumentProxy } from "pdfjs-dist";

import { PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";

import type { ReadonlyValue } from "../../../../../../lib/values";
import type { ViewRect } from "./redaction-geometry";

import { processBatch, range } from "../../../../../../lib/batch";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { releaseCanvas, renderPdfPage } from "../documents-shared/render-pdf-page";
import { replacePageWithImage } from "../documents-shared/replace-page-with-image";
import { openPdfjsDocument } from "../shared/pdfjs-document";
import { findTextMatches, toCanvasRect } from "./redaction-geometry";

export interface RedactionOptions {
  readonly dpi: number;
  readonly stripMetadata: boolean;
}

export async function applyRedactions<SourceType extends PDFDocumentProxy>(
  bytes: Readonly<Uint8Array>,
  source: Readonly<SourceType>,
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
  for await (const [done, pageIndex] of processBatch(pageIndexes.entries())) {
    const rendered = await renderPdfPage(source, pageIndex + 1, scale);
    try {
      rendered.context.fillStyle = "#000000";
      for (const box of boxesByPage.get(pageIndex) ?? []) {
        const rect = toCanvasRect(box, scale, rendered.canvas.width, rendered.canvas.height);
        rendered.context.fillRect(rect.left, rect.top, rect.width, rect.height);
      }

      const image = await canvasToBlob(rendered.canvas, "image/jpeg", 0.92);

      const imageBytes = new Uint8Array(await image.arrayBuffer());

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

function removeFieldsOnPages<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  pageIndexes: readonly number[],
) {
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
    const onRedactedPage = field.acroField.getWidgets().some(function isOnRedactedPage<
      WidgetType extends ReturnType<typeof field.acroField.getWidgets>[number],
    >(widget: ReadonlyValue<WidgetType>) {
      const reference = document.context.getObjectRef(widget.dict);
      return reference ? widgetRefs.has(reference.toString()) : false;
    });
    if (onRedactedPage) form.removeField(field);
  }
}

function stripMetadata<DocumentType extends PDFDocument>(document: Readonly<DocumentType>) {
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

export async function countRemainingMatches(
  bytes: Readonly<Uint8Array>,
  patterns: readonly Readonly<RegExp>[],
) {
  if (patterns.length === 0) return 0;
  const document = await openPdfjsDocument(bytes);
  try {
    let remaining = 0;
    for await (const pageNumber of processBatch(range(1, document.numPages + 1))) {
      const page = await document.getPage(pageNumber);

      const content = await page.getTextContent();
      const items = [];
      for (const item of content.items) if ("str" in item) items.push(item);
      for (const pattern of patterns) remaining += findTextMatches(items, pattern).length;
      page.cleanup();
    }
    return remaining;
  } finally {
    await document.loadingTask.destroy();
  }
}
