import type { BatchOutputFormat } from "../batch-shared/output-format";
import type { TransformOptions } from "./transform-geometry";

export interface TransformSettings extends TransformOptions {
  readonly fillColor: string;
  readonly format: BatchOutputFormat;
  readonly quality: number;
  readonly transparentFill: boolean;
}

export const defaultTransformSettings: TransformSettings = {
  anchor: "center",
  border: 0,
  customRatioHeight: 2,
  customRatioWidth: 3,
  fillColor: "#ffffff",
  flipHorizontal: false,
  flipVertical: false,
  format: "keep",
  quality: 90,
  ratio: "original",
  ratioFit: "crop",
  rotation: 0,
  transparentFill: false,
};
