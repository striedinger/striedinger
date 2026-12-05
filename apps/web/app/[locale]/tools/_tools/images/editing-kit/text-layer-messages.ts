import { textFontMessageKeys } from "./text-font-options";

export const textLayerMessageKeys = [
  ...textFontMessageKeys,
  "Text",
  "Font",
  "Bold",
  "Text Size",
  "Color",
  "Outline",
  "Outline Color",
  "Shadow",
  "Alignment",
  "Left",
  "Center",
  "Right",
  "Rotation",
  "Delete Text",
] as const;

export type TextLayerMessageKey = (typeof textLayerMessageKeys)[number];
