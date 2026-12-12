import {
  concatTransformationMatrix,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  popGraphicsState,
  pushGraphicsState,
  type PDFPage,
} from "pdf-lib";

import type { PdfBox } from "../documents-shared/page-geometry";
import type { DisplayMargins } from "./page-boxes";

import { normalizeRotation } from "../documents-shared/page-geometry";
import { getResizeTransform, growBox, mirrorMargins, shrinkBox, toUserMargins } from "./page-boxes";

export type PageSizeOperation =
  | {
      readonly kind: "crop";
      readonly marginsForPage: (pageIndex: number) => DisplayMargins | undefined;
    }
  | { readonly kind: "margins"; readonly margins: DisplayMargins; readonly mirror: boolean }
  | {
      readonly kind: "resize";
      readonly matchOrientation: boolean;
      readonly scaling: "fit" | "fill";
      readonly target: { readonly height: number; readonly width: number };
    };

const extraBoxes = ["BleedBox", "TrimBox", "ArtBox"] as const;

export async function applyPageSize(
  bytes: Readonly<Uint8Array>,
  pageIndexes: readonly number[],
  operation: PageSizeOperation,
) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = document.getPages();
  for (const pageIndex of pageIndexes) {
    const page = pages[pageIndex];
    if (!page) continue;
    const rotation = normalizeRotation(page.getRotation().angle);
    const box = page.getCropBox();
    switch (operation.kind) {
      case "crop": {
        const margins = operation.marginsForPage(pageIndex);
        const cropped = margins ? shrinkBox(box, toUserMargins(margins, rotation)) : undefined;
        if (cropped) setVisibleBox(page, cropped, false);
        break;
      }
      case "margins": {
        const margins =
          operation.mirror && pageIndex % 2 === 1
            ? mirrorMargins(operation.margins)
            : operation.margins;
        setVisibleBox(page, growBox(box, toUserMargins(margins, rotation)), true);
        break;
      }
      case "resize":
        resizePage(document, page, box, operation);
        break;
    }
  }
  return document.save();
}

function setVisibleBox<PageType extends PDFPage>(
  page: Readonly<PageType>,
  box: PdfBox,
  includeMediaBox: boolean,
) {
  if (includeMediaBox) page.setMediaBox(box.x, box.y, box.width, box.height);
  page.setCropBox(box.x, box.y, box.width, box.height);
  for (const name of extraBoxes) page.node.delete(PDFName.of(name));
}

function resizePage<DocumentType extends PDFDocument, PageType extends PDFPage>(
  document: Readonly<DocumentType>,
  page: Readonly<PageType>,
  box: PdfBox,
  operation: Extract<PageSizeOperation, { readonly kind: "resize" }>,
) {
  const transform = getResizeTransform(
    box,
    normalizeRotation(page.getRotation().angle),
    operation.target,
    operation.scaling,
    operation.matchOrientation,
  );
  page.node.normalize();
  const start = document.context.register(
    document.context.contentStream([
      pushGraphicsState(),
      concatTransformationMatrix(
        transform.scale,
        0,
        0,
        transform.scale,
        transform.translateX,
        transform.translateY,
      ),
    ]),
  );
  const end = document.context.register(document.context.contentStream([popGraphicsState()]));
  page.node.wrapContentStreams(start, end);
  setVisibleBox(page, { height: transform.height, width: transform.width, x: 0, y: 0 }, true);
  transformAnnotations(page, transform.scale, transform.translateX, transform.translateY);
}

function transformAnnotations<PageType extends PDFPage>(
  page: Readonly<PageType>,
  scale: number,
  translateX: number,
  translateY: number,
) {
  const annots = page.node.Annots();
  if (!annots) return;
  for (let index = 0; index < annots.size(); index += 1) {
    const annotation = annots.lookupMaybe(index, PDFDict);
    if (!annotation) continue;
    for (const key of ["Rect", "QuadPoints"]) {
      const values = annotation.lookupMaybe(PDFName.of(key), PDFArray);
      if (!values) continue;
      const transformed: number[] = [];
      for (let valueIndex = 0; valueIndex < values.size(); valueIndex += 1) {
        const value = values.lookupMaybe(valueIndex, PDFNumber)?.asNumber() ?? 0;
        transformed.push(value * scale + (valueIndex % 2 === 0 ? translateX : translateY));
      }
      annotation.set(PDFName.of(key), page.doc.context.obj(transformed));
    }
  }
}
