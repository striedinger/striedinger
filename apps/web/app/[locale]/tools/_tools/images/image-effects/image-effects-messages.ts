import { effectMessageKeys } from "../editing-kit/effect-labels";

export const imageEffectsMessageKeys = [
  ...effectMessageKeys,
  "Choose Images",
  "Add More",
  "Clear",
  "Remove",
  "Add Photos for Effects",
  "Pick a look or effect, tune it, and apply it to one image or a whole batch.",
  "Your files stay on this device.",
  "Drop files to add them",
  "This file could not be read.",
  "Something went wrong. Try again.",
  "Processing…",
  "Processing {done} of {total}…",
  "Download",
  "Download ZIP",
  "Export",
  "Format",
  "Quality",
  "Effects",
  "Settings",
  "Reset",
  "Before and after",
  "Compare",
  "Before",
  "After",
  "Download ZIP applies the effect to every image.",
] as const;

export type ImageEffectsMessageKey = (typeof imageEffectsMessageKeys)[number];
