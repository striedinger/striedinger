export interface PixelImage {
  readonly data: Uint8ClampedArray;
  readonly height: number;
  readonly width: number;
}

export interface Rgb {
  blue: number;
  green: number;
  red: number;
}

export interface ColorAdjustments {
  brightness: number;
  contrast: number;
  exposure: number;
  highlights: number;
  saturation: number;
  shadows: number;
  tint: number;
  vibrance: number;
  warmth: number;
}

export const neutralColorAdjustments: ColorAdjustments = {
  brightness: 0,
  contrast: 0,
  exposure: 0,
  highlights: 0,
  saturation: 0,
  shadows: 0,
  tint: 0,
  vibrance: 0,
  warmth: 0,
};

export function parseHexColor(hex: string): Rgb {
  const digits = hex.replace(/^#/, "");
  const expanded =
    digits.length === 3
      ? digits
          .split("")
          .map(function doubleDigit(digit) {
            return digit + digit;
          })
          .join("")
      : digits;
  const value = Number.parseInt(expanded, 16);
  if (expanded.length !== 6 || Number.isNaN(value)) return { red: 0, green: 0, blue: 0 };
  return { red: (value >> 16) & 255, green: (value >> 8) & 255, blue: value & 255 };
}

export function toHexColor({ red, green, blue }: Rgb) {
  return `#${[red, green, blue]
    .map(function formatChannel(channel) {
      return Math.round(clampChannel(channel)).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

function clampChannel(value: number) {
  return Math.min(255, Math.max(0, value));
}

export function getLuminance(red: number, green: number, blue: number) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function forEachPixel(
  image: PixelImage,
  transform: (red: number, green: number, blue: number, output: Float64Array) => void,
) {
  const { data } = image;
  const output = new Float64Array(3);
  for (let index = 0; index < data.length; index += 4) {
    transform(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0, output);
    data[index] = output[0] ?? 0;
    data[index + 1] = output[1] ?? 0;
    data[index + 2] = output[2] ?? 0;
  }
}

export function applyColorAdjustments(image: PixelImage, adjustments: ColorAdjustments) {
  const exposureFactor = 2 ** (adjustments.exposure / 50);
  const brightnessOffset = adjustments.brightness * 1.28;
  const contrastFactor =
    adjustments.contrast >= 0 ? 1 + adjustments.contrast / 50 : 1 + adjustments.contrast / 100;
  const warmthOffset = adjustments.warmth * 0.35;
  const tintOffset = adjustments.tint * 0.35;
  const shadowsOffset = adjustments.shadows * 0.9;
  const highlightsOffset = adjustments.highlights * 0.9;
  const saturationFactor = 1 + adjustments.saturation / 100;
  const vibranceAmount = adjustments.vibrance / 100;

  forEachPixel(image, function adjustPixel(red, green, blue, output) {
    let r = red * exposureFactor + brightnessOffset;
    let g = green * exposureFactor + brightnessOffset;
    let b = blue * exposureFactor + brightnessOffset;
    r = (r - 128) * contrastFactor + 128;
    g = (g - 128) * contrastFactor + 128;
    b = (b - 128) * contrastFactor + 128;
    const lightness = clampChannel(getLuminance(r, g, b)) / 255;
    const toneOffset =
      shadowsOffset * (1 - lightness) ** 2 + highlightsOffset * lightness * lightness;
    r += toneOffset + warmthOffset + tintOffset * 0.5;
    g += toneOffset - tintOffset;
    b += toneOffset - warmthOffset + tintOffset * 0.5;
    const luminance = getLuminance(r, g, b);
    const currentSaturation =
      (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
    const colorFactor =
      saturationFactor * (1 + vibranceAmount * (1 - Math.min(1, currentSaturation)));
    output[0] = luminance + (r - luminance) * colorFactor;
    output[1] = luminance + (g - luminance) * colorFactor;
    output[2] = luminance + (b - luminance) * colorFactor;
  });
}

export function applyGrayscale(image: PixelImage) {
  forEachPixel(image, function grayPixel(red, green, blue, output) {
    const luminance = getLuminance(red, green, blue);
    output[0] = luminance;
    output[1] = luminance;
    output[2] = luminance;
  });
}

export function applySepia(image: PixelImage) {
  forEachPixel(image, function sepiaPixel(red, green, blue, output) {
    output[0] = 0.393 * red + 0.769 * green + 0.189 * blue;
    output[1] = 0.349 * red + 0.686 * green + 0.168 * blue;
    output[2] = 0.272 * red + 0.534 * green + 0.131 * blue;
  });
}

export function applyInvert(image: PixelImage) {
  forEachPixel(image, function invertPixel(red, green, blue, output) {
    output[0] = 255 - red;
    output[1] = 255 - green;
    output[2] = 255 - blue;
  });
}

export function applyDuotone(image: PixelImage, dark: Rgb, light: Rgb) {
  forEachPixel(image, function duotonePixel(red, green, blue, output) {
    const amount = getLuminance(red, green, blue) / 255;
    output[0] = dark.red + (light.red - dark.red) * amount;
    output[1] = dark.green + (light.green - dark.green) * amount;
    output[2] = dark.blue + (light.blue - dark.blue) * amount;
  });
}

export function applyPosterize(image: PixelImage, levels: number) {
  const steps = Math.max(1, Math.round(levels) - 1);
  forEachPixel(image, function posterizePixel(red, green, blue, output) {
    output[0] = (Math.round((red / 255) * steps) / steps) * 255;
    output[1] = (Math.round((green / 255) * steps) / steps) * 255;
    output[2] = (Math.round((blue / 255) * steps) / steps) * 255;
  });
}

export function applyThreshold(image: PixelImage, cutoff: number) {
  forEachPixel(image, function thresholdPixel(red, green, blue, output) {
    const value = getLuminance(red, green, blue) >= cutoff ? 255 : 0;
    output[0] = value;
    output[1] = value;
    output[2] = value;
  });
}

export function applySolarize(image: PixelImage, threshold: number) {
  forEachPixel(image, function solarizePixel(red, green, blue, output) {
    output[0] = red > threshold ? 255 - red : red;
    output[1] = green > threshold ? 255 - green : green;
    output[2] = blue > threshold ? 255 - blue : blue;
  });
}

export function applyGamma(image: PixelImage, gamma: number) {
  const table = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) {
    table[value] = 255 * (value / 255) ** (1 / Math.max(0.01, gamma));
  }
  const { data } = image;
  for (let index = 0; index < data.length; index += 4) {
    data[index] = table[data[index] ?? 0] ?? 0;
    data[index + 1] = table[data[index + 1] ?? 0] ?? 0;
    data[index + 2] = table[data[index + 2] ?? 0] ?? 0;
  }
}

export function applyHueShift(image: PixelImage, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const matrix = [
    0.213 + cos * 0.787 - sin * 0.213,
    0.715 - cos * 0.715 - sin * 0.715,
    0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143,
    0.715 + cos * 0.285 + sin * 0.14,
    0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787,
    0.715 - cos * 0.715 + sin * 0.715,
    0.072 + cos * 0.928 + sin * 0.072,
  ] as const;
  forEachPixel(image, function rotatePixelHue(red, green, blue, output) {
    output[0] = matrix[0] * red + matrix[1] * green + matrix[2] * blue;
    output[1] = matrix[3] * red + matrix[4] * green + matrix[5] * blue;
    output[2] = matrix[6] * red + matrix[7] * green + matrix[8] * blue;
  });
}

export function applyColorize(image: PixelImage, color: Rgb) {
  const colorLuminance = getLuminance(color.red, color.green, color.blue);
  forEachPixel(image, function colorizePixel(red, green, blue, output) {
    const offset = getLuminance(red, green, blue) - colorLuminance;
    let r = color.red + offset;
    let g = color.green + offset;
    let b = color.blue + offset;
    const luminance = getLuminance(r, g, b);
    const minimum = Math.min(r, g, b);
    const maximum = Math.max(r, g, b);
    if (minimum < 0) {
      const scale = luminance / Math.max(1e-6, luminance - minimum);
      r = luminance + (r - luminance) * scale;
      g = luminance + (g - luminance) * scale;
      b = luminance + (b - luminance) * scale;
    } else if (maximum > 255) {
      const scale = (255 - luminance) / Math.max(1e-6, maximum - luminance);
      r = luminance + (r - luminance) * scale;
      g = luminance + (g - luminance) * scale;
      b = luminance + (b - luminance) * scale;
    }
    output[0] = r;
    output[1] = g;
    output[2] = b;
  });
}

export function applyFade(image: PixelImage, amount: number) {
  const lift = (amount / 100) * 70;
  const range = (255 - lift - (amount / 100) * 20) / 255;
  forEachPixel(image, function fadePixel(red, green, blue, output) {
    output[0] = lift + red * range;
    output[1] = lift + green * range;
    output[2] = lift + blue * range;
  });
}

function blurChannelPass(
  source: Float32Array,
  target: Float32Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
) {
  const length = horizontal ? width : height;
  const lines = horizontal ? height : width;
  const stride = horizontal ? 1 : width;
  const lineStride = horizontal ? width : 1;
  const windowSize = radius * 2 + 1;
  for (let line = 0; line < lines; line += 1) {
    const start = line * lineStride;
    let sum = 0;
    for (let offset = -radius; offset <= radius; offset += 1) {
      const position = Math.min(length - 1, Math.max(0, offset));
      sum += source[start + position * stride] ?? 0;
    }
    for (let position = 0; position < length; position += 1) {
      target[start + position * stride] = sum / windowSize;
      const leaving = Math.max(0, position - radius);
      const entering = Math.min(length - 1, position + radius + 1);
      sum += (source[start + entering * stride] ?? 0) - (source[start + leaving * stride] ?? 0);
    }
  }
}

export function blurPlane(plane: Float32Array, width: number, height: number, radius: number) {
  const boxRadius = Math.max(0, Math.round(radius / 1.5));
  if (boxRadius === 0 || width === 0 || height === 0) return;
  const scratch = new Float32Array(plane.length);
  for (let pass = 0; pass < 3; pass += 1) {
    blurChannelPass(plane, scratch, width, height, boxRadius, true);
    blurChannelPass(scratch, plane, width, height, boxRadius, false);
  }
}

function extractPlane(image: PixelImage, channel: number) {
  const plane = new Float32Array(image.width * image.height);
  for (let pixel = 0; pixel < plane.length; pixel += 1) {
    plane[pixel] = image.data[pixel * 4 + channel] ?? 0;
  }
  return plane;
}

function writePlane(image: PixelImage, channel: number, plane: Float32Array) {
  for (let pixel = 0; pixel < plane.length; pixel += 1) {
    image.data[pixel * 4 + channel] = plane[pixel] ?? 0;
  }
}

export function applyBlur(image: PixelImage, radius: number) {
  if (radius < 1) return;
  const alpha = extractPlane(image, 3);
  const premultiplied = [0, 1, 2].map(function premultiplyChannel(channel) {
    const plane = extractPlane(image, channel);
    for (let pixel = 0; pixel < plane.length; pixel += 1) {
      plane[pixel] = (plane[pixel] ?? 0) * (alpha[pixel] ?? 0);
    }
    blurPlane(plane, image.width, image.height, radius);
    return plane;
  });
  blurPlane(alpha, image.width, image.height, radius);
  for (const [channel, plane] of premultiplied.entries()) {
    for (let pixel = 0; pixel < plane.length; pixel += 1) {
      const pixelAlpha = alpha[pixel] ?? 0;
      plane[pixel] = pixelAlpha > 0 ? (plane[pixel] ?? 0) / pixelAlpha : 0;
    }
    writePlane(image, channel, plane);
  }
  writePlane(image, 3, alpha);
}

export function applySharpen(image: PixelImage, amount: number, radius = 1.5) {
  if (amount <= 0) return;
  for (let channel = 0; channel < 3; channel += 1) {
    const original = extractPlane(image, channel);
    const blurred = Float32Array.from(original);
    blurPlane(blurred, image.width, image.height, Math.max(1.5, radius));
    for (let pixel = 0; pixel < original.length; pixel += 1) {
      const value = original[pixel] ?? 0;
      original[pixel] = value + (value - (blurred[pixel] ?? 0)) * amount;
    }
    writePlane(image, channel, original);
  }
}

function luminancePlane(image: PixelImage) {
  const plane = new Float32Array(image.width * image.height);
  const { data } = image;
  for (let pixel = 0; pixel < plane.length; pixel += 1) {
    const index = pixel * 4;
    plane[pixel] = getLuminance(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0);
  }
  return plane;
}

function writeGray(image: PixelImage, plane: Float32Array) {
  const { data } = image;
  for (let pixel = 0; pixel < plane.length; pixel += 1) {
    const value = plane[pixel] ?? 0;
    const index = pixel * 4;
    data[index] = value;
    data[index + 1] = value;
    data[index + 2] = value;
  }
}

function samplePlane(plane: Float32Array, width: number, height: number, x: number, y: number) {
  const clampedX = x < 0 ? 0 : x >= width ? width - 1 : x;
  const clampedY = y < 0 ? 0 : y >= height ? height - 1 : y;
  return plane[clampedY * width + clampedX] ?? 0;
}

export function applyEmboss(image: PixelImage, strength: number) {
  const { width, height } = image;
  const source = luminancePlane(image);
  const output = new Float32Array(source.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const gradient =
        -2 * samplePlane(source, width, height, x - 1, y - 1) -
        samplePlane(source, width, height, x, y - 1) -
        samplePlane(source, width, height, x - 1, y) +
        samplePlane(source, width, height, x + 1, y) +
        samplePlane(source, width, height, x, y + 1) +
        2 * samplePlane(source, width, height, x + 1, y + 1);
      output[y * width + x] = 128 + gradient * strength;
    }
  }
  writeGray(image, output);
}

export function applyEdgeDetection(image: PixelImage, strength: number, invert: boolean) {
  const { width, height } = image;
  const source = luminancePlane(image);
  const output = new Float32Array(source.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const topLeft = samplePlane(source, width, height, x - 1, y - 1);
      const top = samplePlane(source, width, height, x, y - 1);
      const topRight = samplePlane(source, width, height, x + 1, y - 1);
      const left = samplePlane(source, width, height, x - 1, y);
      const right = samplePlane(source, width, height, x + 1, y);
      const bottomLeft = samplePlane(source, width, height, x - 1, y + 1);
      const bottom = samplePlane(source, width, height, x, y + 1);
      const bottomRight = samplePlane(source, width, height, x + 1, y + 1);
      const horizontal = topRight + 2 * right + bottomRight - topLeft - 2 * left - bottomLeft;
      const vertical = bottomLeft + 2 * bottom + bottomRight - topLeft - 2 * top - topRight;
      const magnitude = Math.min(255, (Math.hypot(horizontal, vertical) / 4) * strength);
      output[y * width + x] = invert ? 255 - magnitude : magnitude;
    }
  }
  writeGray(image, output);
}

export function applySketch(image: PixelImage, radius: number) {
  const gray = luminancePlane(image);
  const negative = gray.map(function invertValue(value) {
    return 255 - value;
  });
  blurPlane(negative, image.width, image.height, Math.max(1, radius));
  const output = new Float32Array(gray.length);
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const blurred = negative[pixel] ?? 0;
    output[pixel] =
      blurred >= 255 ? 255 : Math.min(255, ((gray[pixel] ?? 0) * 255) / (255 - blurred));
  }
  writeGray(image, output);
}

export function applyHalftone(
  image: PixelImage,
  dotSize: number,
  angleDegrees: number,
  ink: Rgb,
  paper: Rgb,
) {
  const { width, height, data } = image;
  const cell = Math.max(2, dotSize);
  const gray = luminancePlane(image);
  blurPlane(gray, width, height, cell / 2);
  const radians = (angleDegrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const maxRadius = cell * Math.SQRT1_2 + 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x * cos + y * sin;
      const v = -x * sin + y * cos;
      const centerU = (Math.floor(u / cell) + 0.5) * cell;
      const centerV = (Math.floor(v / cell) + 0.5) * cell;
      const centerX = Math.round(centerU * cos - centerV * sin);
      const centerY = Math.round(centerU * sin + centerV * cos);
      const darkness = 1 - samplePlane(gray, width, height, centerX, centerY) / 255;
      const radius = maxRadius * Math.sqrt(Math.max(0, darkness));
      const distance = Math.hypot(u - centerU, v - centerV);
      const coverage = Math.min(1, Math.max(0, radius - distance));
      const index = (y * width + x) * 4;
      data[index] = paper.red + (ink.red - paper.red) * coverage;
      data[index + 1] = paper.green + (ink.green - paper.green) * coverage;
      data[index + 2] = paper.blue + (ink.blue - paper.blue) * coverage;
    }
  }
}

export function applyPixelate(image: PixelImage, blockSize: number) {
  const size = Math.max(1, Math.round(blockSize));
  if (size === 1) return;
  const { width, height, data } = image;
  for (let blockY = 0; blockY < height; blockY += size) {
    for (let blockX = 0; blockX < width; blockX += size) {
      const endX = Math.min(width, blockX + size);
      const endY = Math.min(height, blockY + size);
      const totals = [0, 0, 0, 0];
      let weight = 0;
      for (let y = blockY; y < endY; y += 1) {
        for (let x = blockX; x < endX; x += 1) {
          const index = (y * width + x) * 4;
          const alpha = data[index + 3] ?? 0;
          totals[0] = (totals[0] ?? 0) + (data[index] ?? 0) * alpha;
          totals[1] = (totals[1] ?? 0) + (data[index + 1] ?? 0) * alpha;
          totals[2] = (totals[2] ?? 0) + (data[index + 2] ?? 0) * alpha;
          totals[3] = (totals[3] ?? 0) + alpha;
          weight += 1;
        }
      }
      const alphaTotal = totals[3] ?? 0;
      const average = [
        alphaTotal > 0 ? (totals[0] ?? 0) / alphaTotal : 0,
        alphaTotal > 0 ? (totals[1] ?? 0) / alphaTotal : 0,
        alphaTotal > 0 ? (totals[2] ?? 0) / alphaTotal : 0,
        alphaTotal / weight,
      ];
      for (let y = blockY; y < endY; y += 1) {
        for (let x = blockX; x < endX; x += 1) {
          const index = (y * width + x) * 4;
          data[index] = average[0] ?? 0;
          data[index + 1] = average[1] ?? 0;
          data[index + 2] = average[2] ?? 0;
          data[index + 3] = average[3] ?? 0;
        }
      }
    }
  }
}

export function applyVignette(image: PixelImage, amount: number) {
  const { width, height, data } = image;
  const strength = amount / 100;
  const centerX = width / 2;
  const centerY = height / 2;
  const reach = Math.hypot(centerX, centerY) || 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY) / reach;
      const falloff = smoothstep(0.35, 1, distance) * strength;
      const index = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = data[index + channel] ?? 0;
        data[index + channel] =
          falloff >= 0 ? value * (1 - falloff) : value - (255 - value) * falloff;
      }
    }
  }
}

export function applyGrain(image: PixelImage, amount: number, seed = 1) {
  const random = createRandom(seed);
  const strength = (amount / 100) * 90;
  const { data } = image;
  for (let index = 0; index < data.length; index += 4) {
    const noise = (random() + random() - 1) * strength;
    data[index] = (data[index] ?? 0) + noise;
    data[index + 1] = (data[index + 1] ?? 0) + noise;
    data[index + 2] = (data[index + 2] ?? 0) + noise;
  }
}

export function mixWithOriginal(image: PixelImage, original: Uint8ClampedArray, amount: number) {
  if (amount >= 1) return;
  const { data } = image;
  for (let index = 0; index < data.length; index += 1) {
    const before = original[index] ?? 0;
    data[index] = before + ((data[index] ?? 0) - before) * amount;
  }
}

export function smoothstep(edge0: number, edge1: number, value: number) {
  if (edge1 === edge0) return value < edge0 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createRandom(seed: number) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
