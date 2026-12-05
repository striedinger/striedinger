import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";

import { getCssFontFamily } from "../documents-shared/pdf-css-fonts";
import { textLineHeight } from "./editor-objects";

interface TextBoxStyle {
  bold: boolean;
  family: StandardFontFamily;
  italic: boolean;
  size: number;
}

let measuringContext: CanvasRenderingContext2D | null | undefined;

/** The size in points a text box needs for its lines, measured with the on-screen font. */
export function measureTextBox(text: string, style: TextBoxStyle) {
  measuringContext ??= document.createElement("canvas").getContext("2d");
  const lines = text.split(/\r?\n/);
  let width = style.size;
  if (measuringContext) {
    measuringContext.font = `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.size}px ${getCssFontFamily(style.family)}`;
    for (const line of lines) {
      width = Math.max(width, measuringContext.measureText(line).width);
    }
  }
  return {
    height: style.size * (textLineHeight * (lines.length - 1) + 1.15),
    width: width + style.size * 0.15,
  };
}
