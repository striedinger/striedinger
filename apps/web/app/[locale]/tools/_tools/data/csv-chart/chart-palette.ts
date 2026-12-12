export const chartPaletteClassName =
  "[--chart-1:#257de0] [--chart-2:#f47230] [--chart-3:#00b894] [--chart-4:#f2a600] [--chart-5:#ee7fac] [--chart-6:#008a17] [--chart-7:#6a4ce2] [--chart-8:#ec4647] dark:[--chart-1:#338ced] dark:[--chart-2:#e76624] dark:[--chart-3:#00a888] dark:[--chart-4:#d28e05] dark:[--chart-5:#e24d8b] dark:[--chart-6:#0aac23] dark:[--chart-7:#9887ef] dark:[--chart-8:#eb6263]";

const paletteSize = 8;

export function getSeriesColor(colorIndex: number) {
  return `var(--chart-${(colorIndex % paletteSize) + 1})`;
}

export const otherSliceColor = "var(--color-ios-gray)";

export const chartSurfaceColor = "var(--color-ios-grouped-cell)";
