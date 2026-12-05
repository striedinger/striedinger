import { canvasToBlob, getImageExtension } from "../../../../../../lib/tools/images";
import { createDrawingCanvas, getDrawingContext } from "../batch-shared/drawing-canvas";
import {
  resolveOutputType,
  supportsTransparency,
  type BatchOutputFormat,
} from "../batch-shared/output-format";
import { createTileName, type Tile, type TileOrder } from "./split-geometry";

interface SplitExportOptions {
  baseName: string;
  format: BatchOutputFormat;
  order: TileOrder;
  quality: number;
  sourceType: string;
}

/** Encodes every tile of the image one after another, reporting progress after each. */
export async function exportTiles(
  image: ImageBitmap,
  tiles: readonly Tile[],
  options: SplitExportOptions,
  onProgress: (done: number) => void,
) {
  const type = resolveOutputType(options.format, options.sourceType);
  const extension = getImageExtension(type);
  const files: { data: Blob; name: string }[] = [];

  async function encodeFrom(index: number): Promise<void> {
    const tile = tiles[index];
    if (!tile) return;
    const canvas = createDrawingCanvas(tile.width, tile.height);
    const context = getDrawingContext(canvas);
    if (!supportsTransparency(type)) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, tile.width, tile.height);
    }
    context.drawImage(
      image,
      tile.x,
      tile.y,
      tile.width,
      tile.height,
      0,
      0,
      tile.width,
      tile.height,
    );
    files.push({
      data: await canvasToBlob(canvas, type, options.quality / 100),
      name: createTileName(options.baseName, tile, index, tiles.length, options.order, extension),
    });
    onProgress(index + 1);
    return encodeFrom(index + 1);
  }

  await encodeFrom(0);
  return files;
}
