import { degrees, PDFDocument, rgb, type PDFEmbeddedPage, type PDFPage } from "pdf-lib";

import { normalizeRotation } from "../documents-shared/page-geometry";
import { paperSizes } from "../shared/paper-sizes";
import {
  fitInCell,
  getBookletSides,
  getCellOrder,
  getCreepShift,
  getGrid,
  getRotatedPlacement,
  type PagesPerSheet,
  type ReadingOrder,
} from "./imposition-layout";

export type SheetSize = "A4" | "Letter" | "A3" | "auto";

export interface ImpositionOptions {
  readonly borders: boolean;
  readonly creep: number;
  readonly gutter: number;
  readonly landscape: boolean;
  readonly margin: number;
  readonly mode: "n-up" | "booklet";
  readonly order: ReadingOrder;
  readonly pagesPerSheet: PagesPerSheet;
  readonly sheetSize: SheetSize;
}

interface SourcePage {
  readonly displayHeight: number;
  readonly displayWidth: number;
  readonly embedded: PDFEmbeddedPage;
  readonly rotation: ReturnType<typeof normalizeRotation>;
}

export async function imposePdf(bytes: Readonly<Uint8Array>, options: ImpositionOptions) {
  const source = await PDFDocument.load(bytes, { updateMetadata: false });
  const output = await PDFDocument.create();
  const pages = source.getPages();
  const embeddedPages = await output.embedPages(
    pages,
    pages.map(function getCropBox<PageType extends PDFPage>(page: Readonly<PageType>) {
      const box = page.getCropBox();
      return { bottom: box.y, left: box.x, right: box.x + box.width, top: box.y + box.height };
    }),
  );
  const sourcePages: SourcePage[] = [];
  for (const [index, embedded] of embeddedPages.entries()) {
    const rotation = normalizeRotation(pages[index]?.getRotation().angle ?? 0);
    const isQuarterTurned = rotation === 90 || rotation === 270;
    sourcePages.push({
      displayHeight: isQuarterTurned ? embedded.width : embedded.height,
      displayWidth: isQuarterTurned ? embedded.height : embedded.width,
      embedded,
      rotation,
    });
  }
  if (options.mode === "booklet") imposeBooklet(output, sourcePages, options);
  else imposeNUp(output, sourcePages, options);
  return output.save();
}

function getSheetSize<FirstType extends SourcePage>(
  options: ImpositionOptions,
  first: Readonly<FirstType>,
  autoColumns: number,
  autoRows: number,
  landscape: boolean,
) {
  if (options.sheetSize === "auto") {
    return {
      height: first.displayHeight * autoRows + options.gutter * (autoRows - 1) + options.margin * 2,
      width:
        first.displayWidth * autoColumns + options.gutter * (autoColumns - 1) + options.margin * 2,
    };
  }
  const paper = paperSizes.find(function matchesName(size) {
    return size.name === options.sheetSize;
  }) ?? { height: 842, width: 595 };
  return landscape
    ? { height: paper.width, width: paper.height }
    : { height: paper.height, width: paper.width };
}

function placePage<SheetType extends PDFPage, PageType extends SourcePage>(
  sheet: Readonly<SheetType>,
  page: Readonly<PageType>,
  cell: { readonly height: number; readonly width: number; readonly x: number; readonly y: number },
  borders: boolean,
  shiftX = 0,
) {
  const fit = fitInCell(page.displayWidth, page.displayHeight, cell.width, cell.height);
  const x = cell.x + fit.offsetX + shiftX;
  const y = cell.y + fit.offsetY;
  const placement = getRotatedPlacement(
    page.embedded.width,
    page.embedded.height,
    page.rotation,
    fit.scale,
    x,
    y,
  );
  sheet.drawPage(page.embedded, {
    rotate: degrees(placement.rotate),
    x: placement.x,
    xScale: fit.scale,
    y: placement.y,
    yScale: fit.scale,
  });
  if (borders) {
    sheet.drawRectangle({
      borderColor: rgb(0.55, 0.55, 0.55),
      borderWidth: 0.5,
      height: fit.height,
      width: fit.width,
      x,
      y,
    });
  }
}

function imposeNUp<OutputType extends PDFDocument, Item extends SourcePage>(
  output: Readonly<OutputType>,
  pages: readonly Readonly<Item>[],
  options: ImpositionOptions,
) {
  const [first] = pages;
  if (!first) return;
  const autoLandscape = first.displayWidth <= first.displayHeight;
  const landscape = options.sheetSize === "auto" ? autoLandscape : options.landscape;
  const { columns, rows } = getGrid(options.pagesPerSheet, landscape);
  const sheetSize = getSheetSize(options, first, columns, rows, landscape);
  const cellWidth =
    (sheetSize.width - options.margin * 2 - options.gutter * (columns - 1)) / columns;
  const cellHeight = (sheetSize.height - options.margin * 2 - options.gutter * (rows - 1)) / rows;
  const cells = getCellOrder(columns, rows, options.order);
  let sheet: PDFPage | undefined;
  for (const [index, page] of pages.entries()) {
    const slot = index % cells.length;
    if (slot === 0) sheet = output.addPage([sheetSize.width, sheetSize.height]);
    const cell = cells[slot];
    if (!sheet || !cell) continue;
    placePage(
      sheet,
      page,
      {
        height: cellHeight,
        width: cellWidth,
        x: options.margin + cell.column * (cellWidth + options.gutter),
        y:
          sheetSize.height - options.margin - cell.row * (cellHeight + options.gutter) - cellHeight,
      },
      options.borders,
    );
  }
}

function imposeBooklet<OutputType extends PDFDocument, Item extends SourcePage>(
  output: Readonly<OutputType>,
  pages: readonly Readonly<Item>[],
  options: ImpositionOptions,
) {
  const [first] = pages;
  if (!first) return;
  const sheetSize = getSheetSize(options, first, 2, 1, true);
  const halfWidth = (sheetSize.width - options.margin * 2 - options.gutter) / 2;
  const cellHeight = sheetSize.height - options.margin * 2;
  const sides = getBookletSides(pages.length);
  const sheetCount = sides.length / 2;
  for (const side of sides) {
    const sheet = output.addPage([sheetSize.width, sheetSize.height]);
    const shift = getCreepShift(side.sheet, sheetCount, options.creep);
    const leftPage = side.left === null ? undefined : pages[side.left];
    const rightPage = side.right === null ? undefined : pages[side.right];
    if (leftPage) {
      placePage(
        sheet,
        leftPage,
        { height: cellHeight, width: halfWidth, x: options.margin, y: options.margin },
        options.borders,
        shift,
      );
    }
    if (rightPage) {
      placePage(
        sheet,
        rightPage,
        {
          height: cellHeight,
          width: halfWidth,
          x: options.margin + halfWidth + options.gutter,
          y: options.margin,
        },
        options.borders,
        -shift,
      );
    }
  }
}
