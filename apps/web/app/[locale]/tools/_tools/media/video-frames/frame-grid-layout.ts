interface GridLayoutOptions {
  columns: number;
  /** The upright frame size of the video. */
  frameHeight: number;
  frameWidth: number;
  /** Height reserved above the grid for the file details, or 0 for none. */
  headerHeight: number;
  rows: number;
  /** The width of the finished image. */
  width: number;
}

export interface GridCell {
  height: number;
  width: number;
  x: number;
  y: number;
}

/**
 * Lays out a contact sheet: a header, then rows of equal cells that keep the frame's aspect,
 * separated by a gap proportional to the image width.
 */
export function layoutFrameGrid(options: GridLayoutOptions) {
  const columns = Math.max(1, Math.floor(options.columns));
  const rows = Math.max(1, Math.floor(options.rows));
  const gap = Math.max(2, Math.round(options.width * 0.008));
  const cellWidth = Math.floor((options.width - gap * (columns + 1)) / columns);
  const cellHeight = Math.round((cellWidth * options.frameHeight) / options.frameWidth);
  const top = options.headerHeight + gap;
  const cells: GridCell[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      cells.push({
        height: cellHeight,
        width: cellWidth,
        x: gap + column * (cellWidth + gap),
        y: top + row * (cellHeight + gap),
      });
    }
  }
  return {
    cells,
    gap,
    height: top + rows * (cellHeight + gap),
    width: options.width,
  };
}
