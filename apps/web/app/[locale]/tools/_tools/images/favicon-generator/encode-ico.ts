export interface IcoImage {
  /** Square size in pixels, from 1 to 256. */
  size: number;
  /** A PNG-encoded image, which every browser and Windows Vista or later reads inside ICO files. */
  png: Uint8Array;
}

const headerSize = 6;
const entrySize = 16;

/** Packs PNG images into one `.ico` file, one directory entry per size. */
export function encodeIco(images: readonly IcoImage[]) {
  const totalSize = images.reduce(function addImage(total, image) {
    return total + entrySize + image.png.length;
  }, headerSize);
  const bytes = new Uint8Array(totalSize);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, images.length, true);
  let dataOffset = headerSize + entrySize * images.length;
  for (const [index, image] of images.entries()) {
    if (image.size < 1 || image.size > 256)
      throw new RangeError("ICO images must be 1 to 256 pixels.");
    const entry = headerSize + entrySize * index;
    bytes[entry] = image.size === 256 ? 0 : image.size;
    bytes[entry + 1] = image.size === 256 ? 0 : image.size;
    bytes[entry + 2] = 0;
    bytes[entry + 3] = 0;
    view.setUint16(entry + 4, 1, true);
    view.setUint16(entry + 6, 32, true);
    view.setUint32(entry + 8, image.png.length, true);
    view.setUint32(entry + 12, dataOffset, true);
    bytes.set(image.png, dataOffset);
    dataOffset += image.png.length;
  }
  return bytes;
}
