type ImageContainer =
  | "jpeg"
  | "png"
  | "gif"
  | "webp"
  | "bmp"
  | "tiff"
  | "heic"
  | "avif"
  | "svg"
  | "unknown";

type ColorModel = "gray" | "grayAlpha" | "rgb" | "rgba" | "indexed" | "cmyk" | "ycck";

export interface ImageHeader {
  /** Bits for each channel, such as 8 or 16. */
  bitsPerChannel?: number;
  colorModel?: ColorModel;
  container: ImageContainer;
  height?: number;
  width?: number;
}

/** Reads the format, pixel size, and color depth from the first bytes of an image file. */
export function readImageHeader(bytes: Uint8Array): ImageHeader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpegHeader(bytes, view);
  if (matchesAscii(bytes, 1, "PNG") && bytes[0] === 0x89) return readPngHeader(bytes, view);
  if (matchesAscii(bytes, 0, "GIF8") && bytes.length >= 10) {
    return {
      container: "gif",
      width: view.getUint16(6, true),
      height: view.getUint16(8, true),
      bitsPerChannel: 8,
      colorModel: "indexed",
    };
  }
  if (matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WEBP"))
    return readWebpHeader(bytes, view);
  if (matchesAscii(bytes, 0, "BM") && bytes.length >= 30) {
    const bitCount = view.getUint16(28, true);
    return {
      container: "bmp",
      width: view.getInt32(18, true),
      height: Math.abs(view.getInt32(22, true)),
      bitsPerChannel: Math.min(bitCount, 8),
      colorModel: bitCount <= 8 ? "indexed" : bitCount === 32 ? "rgba" : "rgb",
    };
  }
  if (matchesAscii(bytes, 0, "II*\0") || matchesAscii(bytes, 0, "MM\0*"))
    return { container: "tiff" };
  if (matchesAscii(bytes, 4, "ftyp")) return readIsoHeader(bytes, view);
  const start = new TextDecoder().decode(bytes.subarray(0, 512)).trimStart();
  if (start.startsWith("<svg") || (start.startsWith("<?xml") && start.includes("<svg"))) {
    return { container: "svg" };
  }
  return { container: "unknown" };
}

function matchesAscii(bytes: Uint8Array, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.codePointAt(index)) return false;
  }
  return true;
}

function readJpegHeader(bytes: Uint8Array, view: DataView): ImageHeader {
  let offset = 2;
  let isAdobe = false;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const length = view.getUint16(offset + 2);
    if (marker === 0xee) isAdobe = true;
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame && offset + 9 < bytes.length) {
      const components = bytes[offset + 9] ?? 3;
      return {
        container: "jpeg",
        bitsPerChannel: bytes[offset + 4] ?? 8,
        height: view.getUint16(offset + 5),
        width: view.getUint16(offset + 7),
        colorModel:
          components === 1 ? "gray" : components === 4 ? (isAdobe ? "ycck" : "cmyk") : "rgb",
      };
    }
    offset += 2 + length;
  }
  return { container: "jpeg" };
}

const pngColorModels: Readonly<Record<number, ColorModel>> = {
  0: "gray",
  2: "rgb",
  3: "indexed",
  4: "grayAlpha",
  6: "rgba",
};

function readPngHeader(bytes: Uint8Array, view: DataView): ImageHeader {
  if (bytes.length < 26 || !matchesAscii(bytes, 12, "IHDR")) return { container: "png" };
  const colorModel = pngColorModels[bytes[25] ?? 2];
  return {
    container: "png",
    width: view.getUint32(16),
    height: view.getUint32(20),
    bitsPerChannel: bytes[24] ?? 8,
    ...(colorModel ? { colorModel } : {}),
  };
}

function readWebpHeader(bytes: Uint8Array, view: DataView): ImageHeader {
  const fourcc = new TextDecoder().decode(bytes.subarray(12, 16));
  if (fourcc === "VP8X" && bytes.length >= 30) {
    const hasAlpha = ((bytes[20] ?? 0) & 0x10) !== 0;
    return {
      container: "webp",
      width: 1 + readUint24(bytes, 24),
      height: 1 + readUint24(bytes, 27),
      bitsPerChannel: 8,
      colorModel: hasAlpha ? "rgba" : "rgb",
    };
  }
  if (fourcc === "VP8L" && bytes.length >= 25) {
    const bits = view.getUint32(21, true);
    return {
      container: "webp",
      width: (bits & 0x3f_ff) + 1,
      height: ((bits >> 14) & 0x3f_ff) + 1,
      bitsPerChannel: 8,
      colorModel: (bits >> 28) & 1 ? "rgba" : "rgb",
    };
  }
  if (fourcc === "VP8 " && bytes.length >= 30) {
    return {
      container: "webp",
      width: view.getUint16(26, true) & 0x3f_ff,
      height: view.getUint16(28, true) & 0x3f_ff,
      bitsPerChannel: 8,
      colorModel: "rgb",
    };
  }
  return { container: "webp" };
}

function readUint24(bytes: Uint8Array, offset: number) {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

/** Reads HEIF and AVIF sizes from the largest `ispe` box and depth from `pixi`. */
function readIsoHeader(bytes: Uint8Array, view: DataView): ImageHeader {
  const brand = new TextDecoder().decode(bytes.subarray(8, 12));
  const container: ImageContainer = brand === "avif" || brand === "avis" ? "avif" : "heic";
  const header: ImageHeader = { container };
  const limit = Math.min(bytes.length - 12, 1 << 20);
  for (let offset = 4; offset < limit; offset += 1) {
    if (matchesAscii(bytes, offset, "ispe")) {
      const width = view.getUint32(offset + 8);
      const height = view.getUint32(offset + 12);
      if (width * height > (header.width ?? 0) * (header.height ?? 0)) {
        header.width = width;
        header.height = height;
      }
    } else if (matchesAscii(bytes, offset, "pixi") && header.bitsPerChannel === undefined) {
      const channels = bytes[offset + 8] ?? 0;
      header.bitsPerChannel = bytes[offset + 9] ?? 8;
      header.colorModel = channels === 1 ? "gray" : channels === 4 ? "rgba" : "rgb";
    }
  }
  return header;
}
