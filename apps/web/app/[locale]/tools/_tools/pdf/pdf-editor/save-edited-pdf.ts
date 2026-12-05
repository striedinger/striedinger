import {
  BlendMode,
  LineCapStyle,
  PDFDocument,
  PDFHexString,
  PDFString,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";

import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { EditorObject, PagePoint, TextObject } from "./editor-objects";
import type { FormValues } from "./form-fields";

import { viewRectToPdfRect } from "../documents-shared/page-geometry";
import {
  createFontCache,
  drawInDisplaySpace,
  getPageGeometry,
  hexToRgb,
  prepareTextRun,
  type PreparedTextRun,
} from "../documents-shared/pdf-lib-drawing";
import { getArrowHead, getStrokePath, placePoints } from "./editor-geometry";
import { textBaseline, textLineHeight } from "./editor-objects";
import { fillFormFields, readFormFields } from "./form-fields";

interface SaveOptions {
  flatten: boolean;
}

/** What saving did that the person should know about. */
export interface SaveReport {
  /** Form text the standard font cannot draw, so the fields were left for viewers to draw. */
  formTextNeedsViewer: boolean;
  /** Text boxes whose characters the standard fonts lack, saved as images. */
  textAsImages: number;
}

/** Opens a document's form for listing, without the editor's other work. */
export async function loadFormFields(bytes: Uint8Array) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  return readFormFields(document);
}

/** Draws the editor's objects onto their pages, fills the form, and saves the document. */
export async function saveEditedPdf(
  bytes: Uint8Array,
  objects: readonly EditorObject[],
  formValues: FormValues,
  options: SaveOptions,
) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const report: SaveReport = { formTextNeedsViewer: false, textAsImages: 0 };
  const appearancesDrawn = fillFormFields(document, formValues);
  report.formTextNeedsViewer = !appearancesDrawn;
  if (options.flatten && appearancesDrawn) document.getForm().flatten();

  const getFont = createFontCache(document);
  const images = new Map<PdfImageAsset, PDFImage>();
  const textRuns = new Map<TextObject, PreparedTextRun[]>();
  for (const object of objects) {
    if (object.kind === "image" && !images.has(object.asset)) {
      // oxlint-disable-next-line no-await-in-loop -- Each image is embedded once, in order.
      const image = await (object.asset.type === "image/png"
        ? document.embedPng(object.asset.bytes)
        : document.embedJpg(object.asset.bytes));
      images.set(object.asset, image);
    }
    if (object.kind === "text") {
      const runs: PreparedTextRun[] = [];
      for (const line of object.text.split(/\r?\n/)) {
        // oxlint-disable-next-line no-await-in-loop -- Lines are prepared in order.
        const run = await prepareTextRun(document, getFont, line, {
          bold: object.bold,
          color: object.color,
          family: object.family,
          italic: object.italic,
          size: object.size,
        });
        runs.push(run);
      }
      if (runs.some(isImageRun)) report.textAsImages += 1;
      textRuns.set(object, runs);
    }
  }

  const pages = document.getPages();
  for (const [pageIndex, page] of pages.entries()) {
    const pageObjects = objects.filter(function isOnPage(object) {
      return object.pageIndex === pageIndex;
    });
    if (pageObjects.length === 0) continue;
    const geometry = getPageGeometry(page);
    drawInDisplaySpace(page, geometry, function drawObjects() {
      for (const object of pageObjects) {
        drawObject(page, geometry.displayHeight, object, images, textRuns);
      }
    });
    for (const object of pageObjects) {
      if (object.kind !== "note") continue;
      const annotation = document.context.obj({
        C: [...colorComponents(object.color)],
        Contents: PDFHexString.fromText(object.text),
        F: 4,
        M: PDFString.fromDate(new Date()),
        Name: "Comment",
        Open: false,
        Rect: viewRectToPdfRect(geometry, object.rect),
        Subtype: "Text",
        Type: "Annot",
      });
      page.node.addAnnot(document.context.register(annotation));
    }
  }
  return { bytes: await document.save({ updateFieldAppearances: false }), report };
}

function linePath(points: readonly PagePoint[]) {
  return points
    .map(function describePoint(point, index) {
      return `${index === 0 ? "M" : "L"} ${point[0]} ${point[1]}`;
    })
    .join(" ");
}

function isImageRun(run: PreparedTextRun) {
  return run.asImage;
}

function colorComponents(hex: string) {
  const color = hexToRgb(hex);
  return [color.red, color.green, color.blue] as const;
}

function drawObject(
  page: PDFPage,
  pageHeight: number,
  object: EditorObject,
  images: ReadonlyMap<PdfImageAsset, PDFImage>,
  textRuns: ReadonlyMap<TextObject, PreparedTextRun[]>,
) {
  const { rect } = object;
  const bottom = pageHeight - rect.top - rect.height;
  function drawPath(path: string, color: string, lineWidth: number, filled = false) {
    page.drawSvgPath(path, {
      borderColor: hexToRgb(color),
      borderLineCap: LineCapStyle.Round,
      borderWidth: lineWidth,
      ...(filled ? { color: hexToRgb(color) } : {}),
      x: 0,
      y: pageHeight,
    });
  }
  switch (object.kind) {
    case "note": {
      return;
    }
    case "whiteout": {
      page.drawRectangle({
        color: hexToRgb("#ffffff"),
        height: rect.height,
        width: rect.width,
        x: rect.left,
        y: bottom,
      });
      return;
    }
    case "highlight": {
      page.drawRectangle({
        blendMode: BlendMode.Multiply,
        color: hexToRgb(object.color),
        height: rect.height,
        opacity: 0.4,
        width: rect.width,
        x: rect.left,
        y: bottom,
      });
      return;
    }
    case "underline":
    case "strikeout": {
      const thickness = Math.max(1, rect.height * 0.08);
      const y = object.kind === "underline" ? bottom + thickness : bottom + rect.height * 0.45;
      page.drawLine({
        color: hexToRgb(object.color),
        end: { x: rect.left + rect.width, y },
        start: { x: rect.left, y },
        thickness,
      });
      return;
    }
    case "rectangle": {
      const inset = object.lineWidth / 2;
      page.drawRectangle({
        borderColor: hexToRgb(object.color),
        borderWidth: object.lineWidth,
        height: Math.max(rect.height - object.lineWidth, 0),
        width: Math.max(rect.width - object.lineWidth, 0),
        x: rect.left + inset,
        y: bottom + inset,
      });
      return;
    }
    case "ellipse": {
      page.drawEllipse({
        borderColor: hexToRgb(object.color),
        borderWidth: object.lineWidth,
        x: rect.left + rect.width / 2,
        xScale: Math.max(rect.width - object.lineWidth, 0) / 2,
        y: bottom + rect.height / 2,
        yScale: Math.max(rect.height - object.lineWidth, 0) / 2,
      });
      return;
    }
    case "line":
    case "arrow": {
      const [from, to] = placePoints([object.from, object.to], rect);
      if (!from || !to) return;
      drawPath(linePath([from, to]), object.color, object.lineWidth);
      if (object.kind === "arrow") {
        const [first, second] = getArrowHead(from, to, object.lineWidth);
        drawPath(`${linePath([first, to, second])} Z`, object.color, object.lineWidth, true);
      }
      return;
    }
    case "ink": {
      drawPath(getStrokePath(placePoints(object.points, rect)), object.color, object.lineWidth);
      return;
    }
    case "image": {
      const image = images.get(object.asset);
      if (image) {
        page.drawImage(image, { height: rect.height, width: rect.width, x: rect.left, y: bottom });
      }
      return;
    }
    case "text": {
      for (const [index, run] of (textRuns.get(object) ?? []).entries()) {
        const baseline = rect.top + object.size * (textBaseline + index * textLineHeight);
        run.draw(page, { x: rect.left, y: pageHeight - baseline });
      }
    }
  }
}
