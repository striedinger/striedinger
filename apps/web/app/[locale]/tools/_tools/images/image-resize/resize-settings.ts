import type { BatchOutputFormat } from "../batch-shared/output-format";
import type { ResizeOptions } from "./resize-geometry";

export interface ResizeSettings extends ResizeOptions {
  background: string;
  format: BatchOutputFormat;
  quality: number;
  transparentBackground: boolean;
}

export const defaultResizeSettings: ResizeSettings = {
  allowUpscale: false,
  background: "#ffffff",
  fit: "contain",
  format: "keep",
  height: Number.NaN,
  lockAspect: true,
  lockedSide: "width",
  longestSide: 1600,
  mode: "pixels",
  percent: 50,
  quality: 85,
  transparentBackground: false,
  width: 1200,
};
