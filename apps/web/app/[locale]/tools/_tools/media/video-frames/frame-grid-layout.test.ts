import { describe, expect, it } from "vitest";

import type { GridCell } from "./frame-grid-layout";

import { layoutFrameGrid } from "./frame-grid-layout";

function aspectOf(cell: GridCell | undefined) {
  return cell ? cell.width / cell.height : 0;
}

describe("layoutFrameGrid", function () {
  const layout = layoutFrameGrid({
    columns: 4,
    frameHeight: 1080,
    frameWidth: 1920,
    headerHeight: 100,
    rows: 3,
    width: 2000,
  });

  it("makes one cell per frame with the frame's aspect", function () {
    expect(layout.cells).toHaveLength(12);
    const [first] = layout.cells;
    expect(first).toMatchObject({ x: layout.gap, y: 100 + layout.gap });
    expect(aspectOf(first)).toBeCloseTo(16 / 9, 1);
  });

  it("keeps every cell inside the image", function () {
    for (const cell of layout.cells) {
      expect(cell.x + cell.width).toBeLessThanOrEqual(layout.width);
      expect(cell.y + cell.height).toBeLessThanOrEqual(layout.height);
    }
  });
});
