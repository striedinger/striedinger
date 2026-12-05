export const spriteLayouts = ["packed", "grid", "row", "column"] as const;
export type SpriteLayout = (typeof spriteLayouts)[number];

export interface SpriteSize {
  height: number;
  width: number;
}

export interface PlacedSprite {
  height: number;
  /** The sprite's index in the input. */
  index: number;
  width: number;
  x: number;
  y: number;
}

export interface SpriteSheetLayout {
  height: number;
  sprites: PlacedSprite[];
  width: number;
}

export interface PackOptions {
  layout: SpriteLayout;
  /** Space between sprites and around the edge, in pixels. */
  padding: number;
  powerOfTwo: boolean;
}

/** Arranges sprites on one sheet without overlaps, in a grid, a row, a column, or packed tightly. */
export function packSprites(sizes: readonly SpriteSize[], options: PackOptions): SpriteSheetLayout {
  if (sizes.length === 0) return { width: 0, height: 0, sprites: [] };
  const padding = Math.max(0, Math.round(options.padding));
  const layout = arrange(sizes, options.layout, padding);
  if (!options.powerOfTwo) return layout;
  return { ...layout, width: nextPowerOfTwo(layout.width), height: nextPowerOfTwo(layout.height) };
}

function arrange(
  sizes: readonly SpriteSize[],
  layout: SpriteLayout,
  padding: number,
): SpriteSheetLayout {
  switch (layout) {
    case "row":
      return arrangeLine(sizes, padding, "row");
    case "column":
      return arrangeLine(sizes, padding, "column");
    case "grid":
      return arrangeGrid(sizes, padding);
    case "packed":
      return packSkyline(sizes, padding);
  }
}

/** The smallest power of two at least as large as the value, such as 512 for 300. */
function nextPowerOfTwo(value: number) {
  return value <= 1 ? 1 : 2 ** Math.ceil(Math.log2(value));
}

function arrangeLine(sizes: readonly SpriteSize[], padding: number, direction: "row" | "column") {
  let offset = padding;
  let thickness = 0;
  const sprites = sizes.map(function placeSprite(size, index): PlacedSprite {
    const placed =
      direction === "row"
        ? { index, x: offset, y: padding, width: size.width, height: size.height }
        : { index, x: padding, y: offset, width: size.width, height: size.height };
    offset += (direction === "row" ? size.width : size.height) + padding;
    thickness = Math.max(thickness, direction === "row" ? size.height : size.width);
    return placed;
  });
  const across = thickness + padding * 2;
  return direction === "row"
    ? { width: offset, height: across, sprites }
    : { width: across, height: offset, sprites };
}

function arrangeGrid(sizes: readonly SpriteSize[], padding: number): SpriteSheetLayout {
  const cellWidth = Math.max(...sizes.map(selectWidth));
  const cellHeight = Math.max(...sizes.map(selectHeight));
  const columns = Math.ceil(Math.sqrt(sizes.length));
  const rows = Math.ceil(sizes.length / columns);
  const sprites = sizes.map(function placeSprite(size, index): PlacedSprite {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      index,
      x: padding + column * (cellWidth + padding) + Math.floor((cellWidth - size.width) / 2),
      y: padding + row * (cellHeight + padding) + Math.floor((cellHeight - size.height) / 2),
      width: size.width,
      height: size.height,
    };
  });
  return {
    width: padding + columns * (cellWidth + padding),
    height: padding + rows * (cellHeight + padding),
    sprites,
  };
}

function selectWidth(size: SpriteSize) {
  return size.width;
}

function selectHeight(size: SpriteSize) {
  return size.height;
}

interface SkylineSegment {
  width: number;
  x: number;
  y: number;
}

/**
 * Packs sprites tallest first with the skyline bottom-left heuristic, trying several sheet
 * widths and keeping the arrangement with the smallest, most square area.
 */
function packSkyline(sizes: readonly SpriteSize[], padding: number): SpriteSheetLayout {
  const order = sizes
    .map(function withIndex(size, index) {
      return { ...size, index };
    })
    .toSorted(function byHeight(first, second) {
      return second.height - first.height || second.width - first.width;
    });
  const totalArea = sizes.reduce(function sumArea(total, size) {
    return total + (size.width + padding) * (size.height + padding);
  }, 0);
  const widest = Math.max(...sizes.map(selectWidth)) + padding;
  const idealWidth = Math.ceil(Math.sqrt(totalArea));
  let best: SpriteSheetLayout | undefined;
  for (const factor of [0.8, 0.9, 1, 1.1, 1.25, 1.5, 2]) {
    const width = Math.max(widest, Math.ceil(idealWidth * factor));
    const candidate = packIntoWidth(order, width, padding);
    if (!best || score(candidate) < score(best)) best = candidate;
  }
  return best ?? { width: 0, height: 0, sprites: [] };
}

function score(layout: SpriteSheetLayout) {
  return layout.width * layout.height + Math.abs(layout.width - layout.height);
}

function packIntoWidth(
  order: readonly (SpriteSize & { index: number })[],
  binWidth: number,
  padding: number,
): SpriteSheetLayout {
  let skyline: SkylineSegment[] = [{ x: 0, y: 0, width: binWidth }];
  const sprites: PlacedSprite[] = [];
  let usedWidth = 0;
  let usedHeight = 0;
  for (const sprite of order) {
    const width = sprite.width + padding;
    const height = sprite.height + padding;
    let bestX = 0;
    let bestY = Number.POSITIVE_INFINITY;
    for (const segment of skyline) {
      const y = findRestingHeight(skyline, segment.x, width, binWidth);
      if (y !== undefined && (y + height < bestY + height || (y === bestY && segment.x < bestX))) {
        bestX = segment.x;
        bestY = y;
      }
    }
    if (!Number.isFinite(bestY)) {
      bestX = 0;
      bestY = Math.max(...skyline.map(selectTop));
    }
    sprites.push({
      index: sprite.index,
      x: bestX + padding,
      y: bestY + padding,
      width: sprite.width,
      height: sprite.height,
    });
    skyline = raiseSkyline(skyline, bestX, width, bestY + height);
    usedWidth = Math.max(usedWidth, bestX + width);
    usedHeight = Math.max(usedHeight, bestY + height);
  }
  return {
    width: usedWidth + padding,
    height: usedHeight + padding,
    sprites: sprites.toSorted(function byIndex(first, second) {
      return first.index - second.index;
    }),
  };
}

function selectTop(segment: SkylineSegment) {
  return segment.y;
}

function findRestingHeight(
  skyline: readonly SkylineSegment[],
  x: number,
  width: number,
  binWidth: number,
) {
  if (x + width > binWidth) return undefined;
  let y = 0;
  for (const segment of skyline) {
    if (segment.x + segment.width <= x || segment.x >= x + width) continue;
    y = Math.max(y, segment.y);
  }
  return y;
}

function raiseSkyline(skyline: readonly SkylineSegment[], x: number, width: number, top: number) {
  const end = x + width;
  const next: SkylineSegment[] = [];
  for (const segment of skyline) {
    const segmentEnd = segment.x + segment.width;
    if (segmentEnd <= x || segment.x >= end) {
      next.push(segment);
      continue;
    }
    if (segment.x < x) next.push({ x: segment.x, y: segment.y, width: x - segment.x });
    if (segmentEnd > end) next.push({ x: end, y: segment.y, width: segmentEnd - end });
  }
  next.push({ x, y: top, width });
  next.sort(function byX(first, second) {
    return first.x - second.x;
  });
  const merged: SkylineSegment[] = [];
  for (const segment of next) {
    const previous = merged.at(-1);
    if (previous && previous.y === segment.y && previous.x + previous.width === segment.x) {
      previous.width += segment.width;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}
