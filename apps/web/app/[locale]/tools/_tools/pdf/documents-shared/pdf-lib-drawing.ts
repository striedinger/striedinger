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

/** Embeds a standard font once per document and style. */
export function createFontCache(document: PDFDocument) {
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

export function getPageGeometry(page: PDFPage): PageGeometry {
  return createPageGeometry(page.getCropBox(), page.getRotation().angle);
}

/**
 * Runs drawing code in display space: origin at the bottom left of the page as viewers show it,
 * so text and shapes come out upright on rotated pages and inside the visible box.
 */
export function drawInDisplaySpace(page: PDFPage, geometry: PageGeometry, draw: () => void) {
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...getDisplayToPdfMatrix(geometry)),
  );
  draw();
  page.pushOperators(popGraphicsState());
}

/** Converts `#rrggbb` to a pdf-lib color. */
export function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

interface TextRunOptions {
  bold?: boolean;
  color: string;
  family: StandardFontFamily;
  italic?: boolean;
  size: number;
}

interface DrawTextRunOptions {
  opacity?: number;
  /** Counterclockwise, in degrees, around the baseline origin. */
  rotate?: number;
  x: number;
  y: number;
}

/** A line of text ready to place: its width is known before it is drawn. */
export interface PreparedTextRun {
  /** True when the text was drawn as an image because the standard fonts lack its characters. */
  asImage: boolean;
  draw: (page: PDFPage, options: DrawTextRunOptions) => void;
  height: number;
  width: number;
}

/**
 * Prepares one line of text in a standard font, or, for characters those fonts cannot encode,
 * as a high-resolution image of the text set in the browser's fonts.
 */
export async function prepareTextRun(
  document: PDFDocument,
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
