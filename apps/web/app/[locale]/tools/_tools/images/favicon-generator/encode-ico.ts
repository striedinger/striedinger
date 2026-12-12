export interface IcoImage {
  readonly size: number;
  readonly png: Readonly<Uint8Array>;
}

const headerSize = 6;
const entrySize = 16;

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
    const dimension = image.size;
    if (!Number.isInteger(dimension) || dimension < 1 || dimension > 256)
      throw new RangeError("ICO images must be 1 to 256 pixels.");
    const entry = headerSize + entrySize * index;
    bytes[entry] = dimension === 256 ? 0 : dimension;
    bytes[entry + 1] = dimension === 256 ? 0 : dimension;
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
