import { PDFDocument, rgb } from "pdf-lib";

import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";

import { createFontCache } from "../documents-shared/pdf-lib-drawing";
import { paginateLines, wrapText } from "./layout-text";

export interface TextPdfOptions {
  family: StandardFontFamily;
  fontSize: number;
  lineHeight: number;
  /** In points. */
  margin: number;
  pageHeight: number;
  pageNumbers: boolean;
  pageWidth: number;
  title: string;
}

/** Sets plain text on pages with a standard PDF font, so the text stays selectable. */
export async function textToPdf(text: string, options: TextPdfOptions) {
  const document = await PDFDocument.create();
  const font = await createFontCache(document)(options.family);
  const contentWidth = options.pageWidth - options.margin * 2;
  const leading = options.fontSize * options.lineHeight;
  const footerSpace = options.pageNumbers ? options.fontSize * 2.5 : 0;
  const contentHeight = options.pageHeight - options.margin * 2 - footerSpace;
  const lines = wrapText(
    text,
    function measure(value) {
      return font.widthOfTextAtSize(value, options.fontSize);
    },
    contentWidth,
  );
  const pages = paginateLines(lines, contentHeight / leading);
  for (const [pageIndex, pageLines] of pages.entries()) {
    const page = document.addPage([options.pageWidth, options.pageHeight]);
    let y = options.pageHeight - options.margin - options.fontSize;
    for (const line of pageLines) {
      if (line) {
        page.drawText(line, {
          color: rgb(0.07, 0.07, 0.07),
          font,
          size: options.fontSize,
          x: options.margin,
          y,
        });
      }
      y -= leading;
    }
    if (options.pageNumbers) {
      const label = `${pageIndex + 1} / ${pages.length}`;
      const size = Math.max(7, options.fontSize * 0.8);
      page.drawText(label, {
        color: rgb(0.4, 0.4, 0.4),
        font,
        size,
        x: (options.pageWidth - font.widthOfTextAtSize(label, size)) / 2,
        y: options.margin / 2,
      });
    }
  }
  if (options.title) document.setTitle(options.title);
  return document.save();
}
