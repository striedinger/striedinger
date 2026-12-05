export interface TreemapRect<Data> {
  data: Data;
  height: number;
  width: number;
  x: number;
  y: number;
}

interface Bounds {
  height: number;
  width: number;
  x: number;
  y: number;
}

interface WeightedItem<Data> {
  area: number;
  data: Data;
}

/**
 * Lays items out as a squarified treemap (Bruls, Huizing, and van Wijk): rectangles whose
 * areas are proportional to their values and whose shapes stay as close to square as
 * possible. Items with no value are left out.
 */
export function squarify<Data>(
  items: readonly { data: Data; value: number }[],
  bounds: Bounds,
): TreemapRect<Data>[] {
  const positive = items
    .filter(function hasValue(item) {
      return item.value > 0;
    })
    .toSorted(function byValueDescending(left, right) {
      return right.value - left.value;
    });
  const total = positive.reduce(function addValue(sum, item) {
    return sum + item.value;
  }, 0);
  if (total === 0 || bounds.width <= 0 || bounds.height <= 0) return [];
  const scale = (bounds.width * bounds.height) / total;
  const weighted = positive.map(function toArea(item) {
    return { area: item.value * scale, data: item.data };
  });
  const rects: TreemapRect<Data>[] = [];
  let remaining = { ...bounds };
  let row: WeightedItem<Data>[] = [];

  for (const item of weighted) {
    const side = Math.min(remaining.width, remaining.height);
    if (row.length === 0 || worstRatio([...row, item], side) <= worstRatio(row, side)) {
      row.push(item);
      continue;
    }
    remaining = placeRow(row, remaining, rects);
    row = [item];
  }
  if (row.length > 0) placeRow(row, remaining, rects);
  return rects;
}

function worstRatio(row: readonly WeightedItem<unknown>[], side: number) {
  let sum = 0;
  let largest = 0;
  let smallest = Number.POSITIVE_INFINITY;
  for (const item of row) {
    sum += item.area;
    largest = Math.max(largest, item.area);
    smallest = Math.min(smallest, item.area);
  }
  const sideSquared = side * side;
  const sumSquared = sum * sum;
  return Math.max((sideSquared * largest) / sumSquared, sumSquared / (sideSquared * smallest));
}

function placeRow<Data>(
  row: readonly WeightedItem<Data>[],
  bounds: Bounds,
  rects: TreemapRect<Data>[],
): Bounds {
  const rowArea = row.reduce(function addArea(sum, item) {
    return sum + item.area;
  }, 0);
  if (bounds.width >= bounds.height) {
    const columnWidth = rowArea / bounds.height;
    let y = bounds.y;
    for (const item of row) {
      const height = item.area / columnWidth;
      rects.push({ data: item.data, x: bounds.x, y, width: columnWidth, height });
      y += height;
    }
    return {
      x: bounds.x + columnWidth,
      y: bounds.y,
      width: bounds.width - columnWidth,
      height: bounds.height,
    };
  }
  const rowHeight = rowArea / bounds.width;
  let x = bounds.x;
  for (const item of row) {
    const width = item.area / rowHeight;
    rects.push({ data: item.data, x, y: bounds.y, width, height: rowHeight });
    x += width;
  }
  return {
    x: bounds.x,
    y: bounds.y + rowHeight,
    width: bounds.width,
    height: bounds.height - rowHeight,
  };
}
