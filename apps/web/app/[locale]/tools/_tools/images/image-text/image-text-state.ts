import type { Size } from "../editing-kit/geometry";
import type { TextAlignment, TextFontId, TextLayer } from "../editing-kit/text-layers";
import type { MeasureText } from "./layout-text";

import { fitTextToBox, getTextBlockHeight, wrapText } from "./layout-text";

export type ImageTextMode = "meme" | "caption" | "free";

export interface MemeSettings {
  readonly autoSize: boolean;
  readonly bottom: string;
  readonly color: string;
  readonly fontId: TextFontId;
  readonly outlineColor: string;
  readonly size: number;
  readonly top: string;
  readonly uppercase: boolean;
}

export interface CaptionSettings {
  readonly align: TextAlignment;
  readonly barColor: string;
  readonly bold: boolean;
  readonly color: string;
  readonly fontId: TextFontId;
  readonly padding: number;
  readonly position: "top" | "bottom";
  readonly size: number;
  readonly text: string;
}

export interface ImageTextState {
  readonly caption: CaptionSettings;
  readonly layers: readonly TextLayer[];
  readonly meme: MemeSettings;
  readonly mode: ImageTextMode;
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

export const memeOutlineWidth = 7;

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
