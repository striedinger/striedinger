import type { MapBounds } from "./map-format";

export interface GridEntry {
  readonly minimumX: number;
  readonly minimumZ: number;
  readonly maximumX: number;
  readonly maximumZ: number;
}

export class SpatialGrid {
  private readonly cellSize: number;
  private readonly columns: number;
  private readonly rows: number;
  private readonly originX: number;
  private readonly originZ: number;
  private readonly cells: ReadonlyMap<number, readonly number[]>;

  constructor(bounds: MapBounds, cellSize: number, entries: readonly (GridEntry | null)[]) {
    this.cellSize = cellSize;
    this.originX = bounds.minimumX - cellSize;
    this.originZ = bounds.minimumZ - cellSize;
    this.columns = Math.ceil((bounds.maximumX - bounds.minimumX) / cellSize) + 2;
    this.rows = Math.ceil((bounds.maximumZ - bounds.minimumZ) / cellSize) + 2;
    const cells = new Map<number, number[]>();
    entries.forEach((entry, item) => {
      if (entry === null) return;
      for (let row = this.row(entry.minimumZ); row <= this.row(entry.maximumZ); row += 1) {
        for (
          let column = this.column(entry.minimumX);
          column <= this.column(entry.maximumX);
          column += 1
        ) {
          const key = row * this.columns + column;
          const cell = cells.get(key);
          if (cell === undefined) cells.set(key, [item]);
          else cell.push(item);
        }
      }
    });
    this.cells = cells;
  }

  near(x: number, z: number, radius: number, visit: (item: number) => void): void {
    const firstColumn = this.column(x - radius);
    const lastColumn = this.column(x + radius);
    const firstRow = this.row(z - radius);
    const lastRow = this.row(z + radius);
    const single = firstColumn === lastColumn && firstRow === lastRow;
    const seen = single ? null : new Set<number>();
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const cell = this.cells.get(row * this.columns + column);
        if (cell === undefined) continue;
        for (const item of cell) {
          if (seen !== null) {
            if (seen.has(item)) continue;
            seen.add(item);
          }
          visit(item);
        }
      }
    }
  }

  some(x: number, z: number, radius: number, test: (item: number) => boolean): boolean {
    let found = false;
    this.near(x, z, radius, function check(item) {
      found ||= test(item);
    });
    return found;
  }

  private column(x: number): number {
    return Math.max(0, Math.min(this.columns - 1, Math.floor((x - this.originX) / this.cellSize)));
  }

  private row(z: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor((z - this.originZ) / this.cellSize)));
  }
}
