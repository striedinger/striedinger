export const combineDirections = ["vertical", "horizontal", "grid"] as const;
export type CombineDirection = (typeof combineDirections)[number];

export const combineAlignments = ["start", "center", "end"] as const;
export type CombineAlignment = (typeof combineAlignments)[number];

export const sizeMatchings = ["original", "smallest", "largest"] as const;
/** Scales images to a common width (stacked, grid) or height (side by side). */
export type SizeMatching = (typeof sizeMatchings)[number];

export interface CombineOptions {
  alignment: CombineAlignment;
  columns: number;
  direction: CombineDirection;
  padding: number;
  sizeMatching: SizeMatching;
  spacing: number;
}

interface Size {
  height: number;
  width: number;
}

interface Placement {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface CombineLayout {
  height: number;
  placements: Placement[];
  width: number;
}

const alignmentFractions: Readonly<Record<CombineAlignment, number>> = {
  start: 0,
  center: 0.5,
  end: 1,
};

function nonNegative(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function matchSizes(sizes: readonly Size[], side: "height" | "width", matching: SizeMatching) {
  if (matching === "original" || sizes.length === 0) return sizes.map(roundSize);
  const lengths = sizes.map(function readSide(size) {
    return size[side];
  });
  const target = matching === "smallest" ? Math.min(...lengths) : Math.max(...lengths);
  return sizes.map(function scaleSize(size) {
    const scale = target / size[side];
    return roundSize({ width: size.width * scale, height: size.height * scale });
  });
}

function roundSize(size: Size): Size {
  return {
    width: Math.max(1, Math.round(size.width)),
    height: Math.max(1, Math.round(size.height)),
  };
}

/** Places images in a column, a row, or a grid, with spacing between them and padding around. */
export function computeCombineLayout(
  sizes: readonly Size[],
  options: CombineOptions,
): CombineLayout {
  const spacing = nonNegative(options.spacing);
  const padding = nonNegative(options.padding);
  const align = alignmentFractions[options.alignment];
  if (sizes.length === 0) return { height: padding * 2, placements: [], width: padding * 2 };

  if (options.direction === "horizontal") {
    const matched = matchSizes(sizes, "height", options.sizeMatching);
    const rowHeight = Math.max(
      ...matched.map(function readHeight(size) {
        return size.height;
      }),
    );
    let x = padding;
    const placements = matched.map(function place(size) {
      const placement = {
        height: size.height,
        width: size.width,
        x,
        y: padding + Math.round((rowHeight - size.height) * align),
      };
      x += size.width + spacing;
      return placement;
    });
    return { height: rowHeight + padding * 2, placements, width: x - spacing + padding };
  }

  const matched = matchSizes(sizes, "width", options.sizeMatching);
  if (options.direction === "vertical") {
    const columnWidth = Math.max(
      ...matched.map(function readWidth(size) {
        return size.width;
      }),
    );
    let y = padding;
    const placements = matched.map(function place(size) {
      const placement = {
        height: size.height,
        width: size.width,
        x: padding + Math.round((columnWidth - size.width) * align),
        y,
      };
      y += size.height + spacing;
      return placement;
    });
    return { height: y - spacing + padding, placements, width: columnWidth + padding * 2 };
  }

  const columns = Math.min(
    matched.length,
    Number.isFinite(options.columns) ? Math.max(1, Math.round(options.columns)) : 1,
  );
  const rows = Math.ceil(matched.length / columns);
  const cellWidth = Math.max(
    ...matched.map(function readWidth(size) {
      return size.width;
    }),
  );
  const cellHeight = Math.max(
    ...matched.map(function readHeight(size) {
      return size.height;
    }),
  );
  const placements = matched.map(function place(size, index) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      height: size.height,
      width: size.width,
      x: padding + column * (cellWidth + spacing) + Math.round((cellWidth - size.width) * align),
      y: padding + row * (cellHeight + spacing) + Math.round((cellHeight - size.height) * align),
    };
  });
  return {
    height: padding * 2 + rows * cellHeight + (rows - 1) * spacing,
    placements,
    width: padding * 2 + columns * cellWidth + (columns - 1) * spacing,
  };
}

/** The same layout at a smaller scale, for previews or to fit canvas limits. */
export function scaleLayout(layout: CombineLayout, scale: number): CombineLayout {
  if (scale === 1) return layout;
  return {
    height: Math.max(1, Math.round(layout.height * scale)),
    placements: layout.placements.map(function scalePlacement(placement) {
      return {
        height: Math.max(1, Math.round(placement.height * scale)),
        width: Math.max(1, Math.round(placement.width * scale)),
        x: Math.round(placement.x * scale),
        y: Math.round(placement.y * scale),
      };
    }),
    width: Math.max(1, Math.round(layout.width * scale)),
  };
}
