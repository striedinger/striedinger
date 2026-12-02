/** The color spaces decoded here; anything else is left to pdf.js. */
export type SampleColorSpace =
  | { kind: "gray" }
  | { kind: "rgb" }
  | { kind: "cmyk" }
  | { base: "gray" | "rgb" | "cmyk"; highest: number; kind: "indexed"; lookup: Uint8Array };

export type BitsPerComponent = 1 | 2 | 4 | 8 | 16;

/** An image's decoded (unfiltered) sample bytes and how to read them. */
export interface ImageSamples {
  bitsPerComponent: BitsPerComponent;
  colorSpace: SampleColorSpace;
  data: Uint8Array;
  /** The image's /Decode array, when it has one. */
  decode?: readonly number[] | undefined;
  height: number;
  width: number;
}

/** Undoes PNG (10–15) and TIFF (2) predictors, as /DecodeParms /Predictor describes. */
export interface PredictorParameters {
  bitsPerComponent: number;
  colors: number;
  columns: number;
  predictor: number;
}

export function getComponentCount(colorSpace: SampleColorSpace) {
  if (colorSpace.kind === "indexed" || colorSpace.kind === "gray") return 1;
  return colorSpace.kind === "rgb" ? 3 : 4;
}

/** Reads the `index`-th sample of a row as an unsigned integer. */
function readSample(data: Uint8Array, rowStart: number, index: number, bits: BitsPerComponent) {
  if (bits === 8) return data[rowStart + index] ?? 0;
  if (bits === 16) {
    const offset = rowStart + index * 2;
    return ((data[offset] ?? 0) << 8) | (data[offset + 1] ?? 0);
  }
  const bitOffset = index * bits;
  const byte = data[rowStart + (bitOffset >> 3)] ?? 0;
  const shift = 8 - bits - (bitOffset & 7);
  return (byte >> shift) & ((1 << bits) - 1);
}

function cmykToRgb(cyan: number, magenta: number, yellow: number, black: number) {
  return [
    255 * (1 - cyan) * (1 - black),
    255 * (1 - magenta) * (1 - black),
    255 * (1 - yellow) * (1 - black),
  ] as const;
}

/** Converts samples to RGBA pixels. `alpha`, when given, holds one 0–255 value per pixel. */
export function samplesToRgba(samples: ImageSamples, alpha?: Uint8Array): Uint8ClampedArray {
  const { bitsPerComponent, colorSpace, data, height, width } = samples;
  const components = getComponentCount(colorSpace);
  const maximum = 2 ** bitsPerComponent - 1;
  const rowBytes = Math.ceil((width * components * bitsPerComponent) / 8);
  const defaultDecode =
    colorSpace.kind === "indexed"
      ? [0, maximum]
      : Array.from({ length: components * 2 }, function defaultRange(_, index) {
          return index % 2;
        });
  const decode = samples.decode?.length === components * 2 ? samples.decode : defaultDecode;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const values = Array.from<number>({ length: components }).fill(0);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowBytes;
    for (let x = 0; x < width; x += 1) {
      for (let component = 0; component < components; component += 1) {
        const raw = readSample(data, rowStart, x * components + component, bitsPerComponent);
        const low = decode[component * 2] ?? 0;
        const high = decode[component * 2 + 1] ?? 1;
        values[component] = low + (raw * (high - low)) / maximum;
      }
      const pixel = (y * width + x) * 4;
      let red: number;
      let green: number;
      let blue: number;
      if (colorSpace.kind === "indexed") {
        const index = Math.min(colorSpace.highest, Math.max(0, Math.round(values[0] ?? 0)));
        const baseComponents = getComponentCount({ kind: colorSpace.base });
        const entry = index * baseComponents;
        const lookup = Array.from({ length: baseComponents }, function lookupComponent(_, offset) {
          return (colorSpace.lookup[entry + offset] ?? 0) / 255;
        });
        [red, green, blue] = toRgb(colorSpace.base, lookup);
      } else {
        [red, green, blue] = toRgb(colorSpace.kind, values);
      }
      pixels[pixel] = red;
      pixels[pixel + 1] = green;
      pixels[pixel + 2] = blue;
      pixels[pixel + 3] = alpha ? (alpha[y * width + x] ?? 255) : 255;
    }
  }
  return pixels;
}

function toRgb(kind: "gray" | "rgb" | "cmyk", values: readonly number[]) {
  const [first = 0, second = 0, third = 0, fourth = 0] = values;
  if (kind === "gray") return [first * 255, first * 255, first * 255] as const;
  if (kind === "rgb") return [first * 255, second * 255, third * 255] as const;
  return cmykToRgb(first, second, third, fourth);
}

/**
 * Turns a 1-bit stencil mask into black pixels where it paints and transparency elsewhere.
 * Without a /Decode of [1 0], a sample of 0 paints.
 */
export function stencilToRgba(data: Uint8Array, width: number, height: number, inverted: boolean) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const rowBytes = Math.ceil(width / 8);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const paints = (readSample(data, y * rowBytes, x, 1) === 0) !== inverted;
      pixels[(y * width + x) * 4 + 3] = paints ? 255 : 0;
    }
  }
  return pixels;
}

/** Scales one value per pixel to another size by nearest neighbor, for soft masks. */
export function resampleChannel(
  channel: Uint8Array,
  from: { height: number; width: number },
  to: { height: number; width: number },
) {
  if (from.width === to.width && from.height === to.height) return channel;
  const resampled = new Uint8Array(to.width * to.height);
  for (let y = 0; y < to.height; y += 1) {
    const sourceY = Math.min(from.height - 1, Math.floor((y * from.height) / to.height));
    for (let x = 0; x < to.width; x += 1) {
      const sourceX = Math.min(from.width - 1, Math.floor((x * from.width) / to.width));
      resampled[y * to.width + x] = channel[sourceY * from.width + sourceX] ?? 255;
    }
  }
  return resampled;
}

function paeth(left: number, up: number, upLeft: number) {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

/**
 * Reverses a Flate or LZW predictor. Returns `undefined` for predictors this does not handle,
 * such as TIFF prediction on samples smaller than a byte.
 */
export function undoPredictor(data: Uint8Array, parameters: PredictorParameters) {
  const { bitsPerComponent, colors, columns, predictor } = parameters;
  if (predictor <= 1) return data;
  const bytesPerPixel = Math.max(1, Math.ceil((colors * bitsPerComponent) / 8));
  const rowBytes = Math.ceil((colors * bitsPerComponent * columns) / 8);
  if (predictor === 2) {
    if (bitsPerComponent !== 8) return undefined;
    const output = data.slice();
    for (let rowStart = 0; rowStart < output.length; rowStart += rowBytes) {
      for (let index = bytesPerPixel; index < rowBytes; index += 1) {
        const position = rowStart + index;
        if (position >= output.length) break;
        output[position] =
          ((output[position] ?? 0) + (output[position - bytesPerPixel] ?? 0)) & 255;
      }
    }
    return output;
  }
  if (predictor < 10) return undefined;
  const rowCount = Math.floor(data.length / (rowBytes + 1));
  const output = new Uint8Array(rowCount * rowBytes);
  for (let row = 0; row < rowCount; row += 1) {
    const type = data[row * (rowBytes + 1)] ?? 0;
    const input = row * (rowBytes + 1) + 1;
    const start = row * rowBytes;
    for (let index = 0; index < rowBytes; index += 1) {
      const raw = data[input + index] ?? 0;
      const left = index >= bytesPerPixel ? (output[start + index - bytesPerPixel] ?? 0) : 0;
      const up = row > 0 ? (output[start - rowBytes + index] ?? 0) : 0;
      const upLeft =
        row > 0 && index >= bytesPerPixel
          ? (output[start - rowBytes + index - bytesPerPixel] ?? 0)
          : 0;
      let predicted = 0;
      if (type === 1) predicted = left;
      else if (type === 2) predicted = up;
      else if (type === 3) predicted = Math.floor((left + up) / 2);
      else if (type === 4) predicted = paeth(left, up, upLeft);
      output[start + index] = (raw + predicted) & 255;
    }
  }
  return output;
}
