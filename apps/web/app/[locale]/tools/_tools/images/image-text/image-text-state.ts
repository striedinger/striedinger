import type { Size } from "../editing-kit/geometry";
import type { TextAlignment, TextFontId, TextLayer } from "../editing-kit/text-layers";
import type { MeasureText } from "./layout-text";

import { fitTextToBox, getTextBlockHeight, wrapText } from "./layout-text";

export type ImageTextMode = "meme" | "caption" | "free";

export interface MemeSettings {
  autoSize: boolean;
  bottom: string;
  color: string;
  fontId: TextFontId;
  outlineColor: string;
  /** The font size as a percentage of the image width when not sized automatically. */
  size: number;
  top: string;
  uppercase: boolean;
}

export interface CaptionSettings {
  align: TextAlignment;
  barColor: string;
  bold: boolean;
  color: string;
  fontId: TextFontId;
  /** The space around the text as a percentage of the image width. */
  padding: number;
  position: "top" | "bottom";
  /** The font size as a percentage of the image width. */
  size: number;
  text: string;
}

export interface ImageTextState {
  caption: CaptionSettings;
  layers: readonly TextLayer[];
  meme: MemeSettings;
  mode: ImageTextMode;
}

export const defaultMemeSettings: MemeSettings = {
  autoSize: true,
  bottom: "",
  color: "#ffffff",
  fontId: "impact",
  outlineColor: "#000000",
  size: 10,
  top: "",
  uppercase: true,
};

export const defaultCaptionSettings: CaptionSettings = {
  align: "center",
  barColor: "#ffffff",
  bold: true,
  color: "#000000",
  fontId: "system",
  padding: 4,
  position: "top",
  size: 6,
  text: "",
};

/** The outline of classic meme text, as a percentage of its font size. */
export const memeOutlineWidth = 7;

/** Where one meme line sits: its lines, font size, and vertical center, in image pixels. */
export function layoutMemeText(
  text: string,
  edge: "top" | "bottom",
  settings: MemeSettings,
  image: Size,
  measure: MeasureText,
) {
  const content = settings.uppercase ? text.toLocaleUpperCase() : text;
  if (!content.trim()) return null;
  const margin = image.width * 0.03;
  const box = { width: image.width - margin * 2, height: image.height * 0.3 };
  const manualSize = (settings.size / 100) * image.width;
  const { lines, size } = settings.autoSize
    ? fitTextToBox(content, box, measure, { min: image.width * 0.03, max: image.width * 0.13 })
    : { size: manualSize, lines: wrapText(content, box.width, measure, manualSize) };
  const height = getTextBlockHeight(lines.length, size);
  const centerY = edge === "top" ? margin + height / 2 : image.height - margin - height / 2;
  return { lines, size, centerY };
}

/** The caption bar's lines, font size, and height; the bar adds to the image's height. */
export function layoutCaptionBar(settings: CaptionSettings, image: Size, measure: MeasureText) {
  if (!settings.text.trim()) return null;
  const size = (settings.size / 100) * image.width;
  const padding = (settings.padding / 100) * image.width;
  const lines = wrapText(settings.text, Math.max(1, image.width - padding * 2), measure, size);
  return {
    lines,
    size,
    padding,
    height: Math.round(getTextBlockHeight(lines.length, size) + padding * 2),
  };
}
