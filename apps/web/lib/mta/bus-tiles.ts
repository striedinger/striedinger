export interface TileBounds {
  readonly west: number;
  readonly east: number;
  readonly north: number;
  readonly south: number;
}

const tilesAcross = 2 ** 12;

function toColumn(longitude: number): number {
  return Math.floor(((longitude + 180) / 360) * tilesAcross);
}

function toRow(latitude: number): number {
  const radians = (latitude * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tilesAcross);
}

export function getBusTile(longitude: number, latitude: number): string {
  return `${toColumn(longitude)}-${toRow(latitude)}`;
}

export function getBusTiles(bounds: TileBounds): string[] {
  const tiles: string[] = [];
  const lastColumn = toColumn(bounds.east);
  const lastRow = toRow(bounds.south);
  for (let column = toColumn(bounds.west); column <= lastColumn; column += 1)
    for (let row = toRow(bounds.north); row <= lastRow; row += 1) tiles.push(`${column}-${row}`);
  return tiles;
}
