/**
 * Defines the categorical chart palette as CSS variables, with separate steps for dark mode
 * so each hue keeps its contrast against the dark surface.
 */
export const chartPaletteClassName =
  "[--chart-1:#257de0] [--chart-2:#f47230] [--chart-3:#00b894] [--chart-4:#f2a600] [--chart-5:#ee7fac] [--chart-6:#008a17] [--chart-7:#6a4ce2] [--chart-8:#ec4647] dark:[--chart-1:#338ced] dark:[--chart-2:#e76624] dark:[--chart-3:#00a888] dark:[--chart-4:#d28e05] dark:[--chart-5:#e24d8b] dark:[--chart-6:#0aac23] dark:[--chart-7:#9887ef] dark:[--chart-8:#eb6263]";

const paletteSize = 8;

/** The palette color for a series, fixed to its column so it never changes with filtering. */
export function getSeriesColor(colorIndex: number) {
  return `var(--chart-${(colorIndex % paletteSize) + 1})`;
}

/** The neutral color of the slice that gathers small pie slices. */
export const otherSliceColor = "var(--color-ios-gray)";

/** The chart surface, used for the gaps and rings that separate overlapping marks. */
export const chartSurfaceColor = "var(--color-ios-grouped-cell)";
