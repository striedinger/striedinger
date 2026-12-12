interface GridLayoutOptions {
  columns: number;
  frameHeight: number;
  frameWidth: number;
  headerHeight: number;
  rows: number;
  width: number;
}

interface GridCell {
  height: number;
  width: number;
  x: number;
  y: number;
}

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
