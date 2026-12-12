import { optimize } from "svgo/browser";

export interface SvgOptimizationOptions {
  readonly keepDimensions: boolean;
}

export interface SvgWorkerRequest extends SvgOptimizationOptions {
  readonly source: string;
}

export type SvgWorkerResponse = { readonly data: string } | { readonly error: string };

export function optimizeSvgSource(source: string, { keepDimensions }: SvgOptimizationOptions) {
  return optimize(source, {
    multipass: true,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            cleanupNumericValues: { floatPrecision: 3 },
            convertPathData: { floatPrecision: 3 },
          },
        },
      },
      ...(keepDimensions ? [] : ["removeDimensions" as const]),
    ],
  }).data;
}
