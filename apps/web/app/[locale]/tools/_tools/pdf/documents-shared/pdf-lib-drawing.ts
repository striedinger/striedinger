import {
  concatTransformationMatrix,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  StandardFonts,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";

import { createPageGeometry, getDisplayToPdfMatrix, type PageGeometry } from "./page-geometry";
import { getCssFontFamily, type StandardFontFamily } from "./pdf-css-fonts";
import { renderTextImage } from "./render-text-image";
import { isWinAnsiText } from "./win-ansi";

const standardFontNames = {
  courier: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
  helvetica: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  times: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
} as const;

export function createFontCache<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
) {
  const fonts = new Map<string, Promise<PDFFont>>();
  return function getFont(family: StandardFontFamily, bold = false, italic = false) {
    const variant = (bold ? 1 : 0) + (italic ? 2 : 0);
    const name = standardFontNames[family][variant] ?? StandardFonts.Helvetica;
    let font = fonts.get(name);
    if (!font) {
      font = document.embedFont(name);
      fonts.set(name, font);
    }
    return font;
  };
}

export function getPageGeometry<PageType extends PDFPage>(page: Readonly<PageType>): PageGeometry {
  return createPageGeometry(page.getCropBox(), page.getRotation().angle);
}

export function drawInDisplaySpace<PageType extends PDFPage>(
  page: Readonly<PageType>,
  geometry: PageGeometry,
  draw: () => void,
) {
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...getDisplayToPdfMatrix(geometry)),
  );
  draw();
  page.pushOperators(popGraphicsState());
}

export function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

interface TextRunOptions {
  readonly bold?: boolean;
  readonly color: string;
  readonly family: StandardFontFamily;
  readonly italic?: boolean;
  readonly size: number;
}

interface DrawTextRunOptions {
  readonly opacity?: number;
  readonly rotate?: number;
  readonly x: number;
  readonly y: number;
}

export interface PreparedTextRun {
  readonly asImage: boolean;
  readonly draw: <InputPage extends PDFPage>(
    page: Readonly<InputPage>,
    options: DrawTextRunOptions,
  ) => void;
  readonly height: number;
  readonly width: number;
}

export async function prepareTextRun<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  getFont: ReturnType<typeof createFontCache>,
  text: string,
  options: TextRunOptions,
): Promise<PreparedTextRun> {
  const color = hexToRgb(options.color);
  if (isWinAnsiText(text)) {
    const font = await getFont(options.family, options.bold, options.italic);
    return {
      asImage: false,
      draw(page, { opacity = 1, rotate = 0, x, y }) {
        page.drawText(text, {
          color,
          font,
          opacity,
          rotate: degrees(rotate),
          size: options.size,
          x,
          y,
        });
      },
      height: font.heightAtSize(options.size),
      width: font.widthOfTextAtSize(text, options.size),
    };
  }
  const image = await renderTextImage(text, {
    bold: options.bold ?? false,
    color: options.color,
    fontFamily: getCssFontFamily(options.family),
    fontSize: options.size,
    italic: options.italic ?? false,
  });
  const embedded = await document.embedPng(image.png);
  return {
    asImage: true,
    draw(page, { opacity = 1, rotate = 0, x, y }) {
      const radians = (rotate * Math.PI) / 180;
      page.drawImage(embedded, {
        height: image.height,
        opacity,
        rotate: degrees(rotate),
        width: image.width,
        x: x + Math.sin(radians) * image.baselineOffset,
        y: y - Math.cos(radians) * image.baselineOffset,
      });
    },
    height: image.height,
    width: image.width,
  };
}
