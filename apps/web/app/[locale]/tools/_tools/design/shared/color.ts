import { namedColors } from "./named-colors";

/** An sRGB color with channels from 0 to 1, which may fall outside that range before gamut mapping. */
export interface Rgba {
  alpha: number;
  b: number;
  g: number;
  r: number;
}

/** Hue in degrees, saturation and value from 0 to 1. */
export interface Hsva {
  alpha: number;
  h: number;
  s: number;
  v: number;
}

/** Lightness from 0 to 1, chroma from 0 to about 0.4, hue in degrees. */
export interface Oklch {
  alpha: number;
  c: number;
  h: number;
  l: number;
}

interface Oklab {
  a: number;
  b: number;
  l: number;
}

type Vector = readonly [number, number, number];
type Matrix = readonly [Vector, Vector, Vector];

export const colorFormats = [
  "hex",
  "rgb",
  "hsl",
  "hsv",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "cmyk",
] as const;

export type ColorFormat = (typeof colorFormats)[number];

const linearSrgbToXyzD65: Matrix = [
  [0.412_390_799_265_959_34, 0.357_584_339_383_878, 0.180_480_788_401_834_3],
  [0.212_639_005_871_510_27, 0.715_168_678_767_756, 0.072_192_315_360_733_71],
  [0.019_330_818_715_591_82, 0.119_194_779_794_625_98, 0.950_532_152_249_660_7],
];
const xyzD65ToLinearSrgb: Matrix = [
  [3.240_969_941_904_522_6, -1.537_383_177_570_094, -0.498_610_760_293_003_4],
  [-0.969_243_636_280_879_6, 1.875_967_501_507_720_2, 0.041_555_057_407_175_59],
  [0.055_630_079_696_993_66, -0.203_976_958_888_976_52, 1.056_971_514_242_878_6],
];
const d65ToD50: Matrix = [
  [1.047_929_820_840_548_8, 0.022_946_793_341_019_088, -0.050_192_229_543_135_57],
  [0.029_627_815_688_159_344, 0.990_434_484_573_249, -0.017_073_825_029_385_14],
  [-0.009_243_058_152_591_178, 0.015_055_144_896_577_895, 0.751_874_289_958_000_8],
];
const d50ToD65: Matrix = [
  [0.955_473_452_704_218_2, -0.023_098_536_874_261_423, 0.063_259_308_661_021_7],
  [-0.028_369_706_963_208_136, 1.009_995_458_005_822_6, 0.021_041_398_966_943_008],
  [0.012_314_001_688_319_899, -0.020_507_696_433_477_912, 1.330_365_936_608_075_3],
];
const d50White: Vector = [0.964_295_676_429_567_7, 1, 0.825_104_602_510_460_2];
const labEpsilon = 216 / 24_389;
const labKappa = 24_389 / 27;

function multiply(matrix: Matrix, [x, y, z]: Vector): Vector {
  return [
    matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z,
    matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z,
    matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z,
  ];
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHue(hue: number) {
  const normalized = hue % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function toLinear(channel: number) {
  const magnitude = Math.abs(channel);
  const linear = magnitude <= 0.040_45 ? magnitude / 12.92 : ((magnitude + 0.055) / 1.055) ** 2.4;
  return Math.sign(channel) * linear;
}

function toGamma(channel: number) {
  const magnitude = Math.abs(channel);
  const gamma =
    magnitude <= 0.003_130_8 ? magnitude * 12.92 : 1.055 * magnitude ** (1 / 2.4) - 0.055;
  return Math.sign(channel) * gamma;
}

function rgbToLinear({ r, g, b }: Rgba): Vector {
  return [toLinear(r), toLinear(g), toLinear(b)];
}

function linearToRgb([r, g, b]: Vector, alpha: number): Rgba {
  return { r: toGamma(r), g: toGamma(g), b: toGamma(b), alpha };
}

/** Rounds to a number of decimals and drops a negative zero. */
export function roundTo(value: number, decimals: number) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Clips each channel into the displayable sRGB range. */
function clipRgb(color: Rgba): Rgba {
  return {
    r: clamp(color.r, 0, 1),
    g: clamp(color.g, 0, 1),
    b: clamp(color.b, 0, 1),
    alpha: clamp(color.alpha, 0, 1),
  };
}

/** Whether every channel lies in sRGB, allowing for rounding error. */
export function isInSrgbGamut(color: Rgba, tolerance = 0.000_1) {
  return [color.r, color.g, color.b].every(function isInRange(channel) {
    return channel >= -tolerance && channel <= 1 + tolerance;
  });
}

function rgbToHsv({ r, g, b, alpha }: Rgba): Hsva {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  return { h: normalizeHue(hue * 60), s: max === 0 ? 0 : delta / max, v: max, alpha };
}

export function hsvToRgb({ h, s, v, alpha }: Hsva): Rgba {
  function channel(offset: number) {
    const k = (offset + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  }
  return { r: channel(5), g: channel(3), b: channel(1), alpha };
}

function rgbToHsl(color: Rgba) {
  const { r, g, b } = color;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return { h: rgbToHsv(color).h, s: saturation, l: lightness };
}

function hslToRgb(hue: number, saturation: number, lightness: number, alpha: number): Rgba {
  const a = saturation * Math.min(lightness, 1 - lightness);
  function channel(offset: number) {
    const k = (offset + hue / 30) % 12;
    return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }
  return { r: channel(0), g: channel(8), b: channel(4), alpha };
}

function hwbToRgb(hue: number, whiteness: number, blackness: number, alpha: number): Rgba {
  if (whiteness + blackness >= 1) {
    const gray = whiteness / (whiteness + blackness);
    return { r: gray, g: gray, b: gray, alpha };
  }
  const base = hslToRgb(hue, 1, 0.5, alpha);
  const scale = 1 - whiteness - blackness;
  return {
    r: base.r * scale + whiteness,
    g: base.g * scale + whiteness,
    b: base.b * scale + whiteness,
    alpha,
  };
}

function labCompand(value: number) {
  return value > labEpsilon ? Math.cbrt(value) : (labKappa * value + 16) / 116;
}

function rgbToLab(color: Rgba) {
  const [x, y, z] = multiply(d65ToD50, multiply(linearSrgbToXyzD65, rgbToLinear(color)));
  const fx = labCompand(x / d50White[0]);
  const fy = labCompand(y / d50White[1]);
  const fz = labCompand(z / d50White[2]);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

function labToRgb(lightness: number, a: number, b: number, alpha: number): Rgba {
  const fy = (lightness + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const x = fx ** 3 > labEpsilon ? fx ** 3 : (116 * fx - 16) / labKappa;
  const y = lightness > labKappa * labEpsilon ? fy ** 3 : lightness / labKappa;
  const z = fz ** 3 > labEpsilon ? fz ** 3 : (116 * fz - 16) / labKappa;
  const xyz: Vector = [x * d50White[0], y * d50White[1], z * d50White[2]];
  return linearToRgb(multiply(xyzD65ToLinearSrgb, multiply(d50ToD65, xyz)), alpha);
}

function rgbToOklab(color: Rgba): Oklab {
  const [r, g, b] = rgbToLinear(color);
  const l = Math.cbrt(0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b);
  const m = Math.cbrt(0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b);
  const s = Math.cbrt(0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b);
  return {
    l: 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s,
    a: 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s,
    b: 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s,
  };
}

function oklabToRgb({ l: lightness, a, b }: Oklab, alpha: number): Rgba {
  const l = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const m = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const s = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
  return linearToRgb(
    [
      4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s,
      -1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s,
      -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s,
    ],
    alpha,
  );
}

function toPolar(a: number, b: number) {
  const chroma = Math.hypot(a, b);
  return { chroma, hue: chroma < 1e-6 ? 0 : normalizeHue((Math.atan2(b, a) * 180) / Math.PI) };
}

function fromPolar(chroma: number, hue: number) {
  const radians = (hue * Math.PI) / 180;
  return { a: chroma * Math.cos(radians), b: chroma * Math.sin(radians) };
}

export function rgbToOklch(color: Rgba): Oklch {
  const { l, a, b } = rgbToOklab(color);
  const { chroma, hue } = toPolar(a, b);
  return { l, c: chroma, h: hue, alpha: color.alpha };
}

/** Converts OKLCH to sRGB without gamut mapping, so channels may fall outside 0–1. */
export function oklchToRgb({ l, c, h, alpha }: Oklch): Rgba {
  return oklabToRgb({ l, ...fromPolar(c, h) }, alpha);
}

/** The perceptual distance between two colors in OKLab, where about 0.02 is just noticeable. */
function deltaEOk(first: Rgba, second: Rgba) {
  const a = rgbToOklab(first);
  const b = rgbToOklab(second);
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
}

/**
 * Maps an OKLCH color into sRGB with the CSS Color 4 algorithm: it lowers chroma at constant
 * lightness and hue until clipping changes the color by less than a just noticeable difference.
 */
export function oklchToRgbInGamut(color: Oklch): Rgba {
  if (color.l >= 1) return { r: 1, g: 1, b: 1, alpha: color.alpha };
  if (color.l <= 0) return { r: 0, g: 0, b: 0, alpha: color.alpha };
  const direct = oklchToRgb(color);
  if (isInSrgbGamut(direct)) return clipRgb(direct);
  const justNoticeable = 0.02;
  const epsilon = 0.000_1;
  let minimum = 0;
  let maximum = color.c;
  let minimumInGamut = true;
  let clipped = clipRgb(direct);
  if (deltaEOk(clipped, direct) < justNoticeable) return clipped;
  while (maximum - minimum > epsilon) {
    const chroma = (minimum + maximum) / 2;
    const current = oklchToRgb({ ...color, c: chroma });
    if (minimumInGamut && isInSrgbGamut(current)) {
      minimum = chroma;
      continue;
    }
    clipped = clipRgb(current);
    const difference = deltaEOk(clipped, current);
    if (difference < justNoticeable) {
      if (justNoticeable - difference < epsilon) return clipped;
      minimumInGamut = false;
      minimum = chroma;
    } else {
      maximum = chroma;
    }
  }
  return clipped;
}

/** Brings any color into sRGB by gamut mapping in OKLCH. */
function toSrgbGamut(color: Rgba): Rgba {
  return isInSrgbGamut(color) ? clipRgb(color) : oklchToRgbInGamut(rgbToOklch(color));
}

function parseHex(input: string): Rgba | undefined {
  const match = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(input);
  const digits = match?.[1];
  if (!digits) return undefined;
  const expanded =
    digits.length <= 4
      ? digits.replaceAll(/[\da-f]/gi, function doubleDigit(digit) {
          return digit + digit;
        })
      : digits;
  function channel(index: number) {
    return Number.parseInt(expanded.slice(index * 2, index * 2 + 2), 16) / 255;
  }
  return {
    r: channel(0),
    g: channel(1),
    b: channel(2),
    alpha: expanded.length === 8 ? channel(3) : 1,
  };
}

interface Argument {
  isNone: boolean;
  isPercent: boolean;
  unit: string;
  value: number;
}

function parseArgument(token: string): Argument | undefined {
  if (token.toLowerCase() === "none") return { value: 0, isPercent: false, isNone: true, unit: "" };
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|grad|turn)?$/i.exec(token);
  if (!match?.[1]) return undefined;
  const unit = (match[2] ?? "").toLowerCase();
  return { value: Number(match[1]), isPercent: unit === "%", isNone: false, unit };
}

function parseHue(argument: Argument) {
  switch (argument.unit) {
    case "rad":
      return (argument.value * 180) / Math.PI;
    case "grad":
      return argument.value * 0.9;
    case "turn":
      return argument.value * 360;
    default:
      return argument.value;
  }
}

function parseAlpha(argument: Argument | undefined) {
  if (!argument) return 1;
  return clamp(argument.isPercent ? argument.value / 100 : argument.value, 0, 1);
}

/** A number that reads either as a percentage of `percentScale` or as a plain number. */
function scaled(argument: Argument, percentScale: number) {
  return argument.isPercent ? (argument.value / 100) * percentScale : argument.value;
}

function splitArguments(body: string) {
  const [channels = "", alpha] = body.split("/");
  const parts = channels
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (alpha !== undefined) parts.push(alpha.trim());
  return parts;
}

function cmykChannel(argument: Argument, key: number) {
  return (1 - clamp(scaled(argument, 1), 0, 1)) * (1 - key);
}

function parseFunction(name: string, args: readonly Argument[]): Rgba | undefined {
  const [first, second, third, fourth, fifth] = args;
  if (!first || !second || !third) return undefined;
  switch (name) {
    case "rgb":
    case "rgba":
      return {
        r: scaled(first, 1) / (first.isPercent ? 1 : 255),
        g: scaled(second, 1) / (second.isPercent ? 1 : 255),
        b: scaled(third, 1) / (third.isPercent ? 1 : 255),
        alpha: parseAlpha(fourth),
      };
    case "hsl":
    case "hsla":
      return hslToRgb(
        normalizeHue(parseHue(first)),
        clamp(second.value / 100, 0, 1),
        clamp(third.value / 100, 0, 1),
        parseAlpha(fourth),
      );
    case "hsv":
    case "hsb":
      return hsvToRgb({
        h: normalizeHue(parseHue(first)),
        s: clamp(second.value / 100, 0, 1),
        v: clamp(third.value / 100, 0, 1),
        alpha: parseAlpha(fourth),
      });
    case "hwb":
      return hwbToRgb(
        normalizeHue(parseHue(first)),
        clamp(second.value / 100, 0, 1),
        clamp(third.value / 100, 0, 1),
        parseAlpha(fourth),
      );
    case "lab":
      return labToRgb(
        scaled(first, 100),
        scaled(second, 125),
        scaled(third, 125),
        parseAlpha(fourth),
      );
    case "lch": {
      const { a, b } = fromPolar(Math.max(0, scaled(second, 150)), parseHue(third));
      return labToRgb(scaled(first, 100), a, b, parseAlpha(fourth));
    }
    case "oklab":
      return oklabToRgb(
        { l: scaled(first, 1), a: scaled(second, 0.4), b: scaled(third, 0.4) },
        parseAlpha(fourth),
      );
    case "oklch":
      return oklchToRgb({
        l: scaled(first, 1),
        c: Math.max(0, scaled(second, 0.4)),
        h: parseHue(third),
        alpha: parseAlpha(fourth),
      });
    case "cmyk":
    case "device-cmyk": {
      if (!fourth) return undefined;
      const key = clamp(scaled(fourth, 1), 0, 1);
      return {
        r: cmykChannel(first, key),
        g: cmykChannel(second, key),
        b: cmykChannel(third, key),
        alpha: parseAlpha(fifth),
      };
    }
    default:
      return undefined;
  }
}

/**
 * Parses any CSS color: hex, named colors, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`,
 * `oklab()`, `oklch()`, plus `hsv()`/`hsb()` and `cmyk()`/`device-cmyk()`. Returns
 * `undefined` for anything else. Wide-gamut results keep their out-of-range channels.
 */
export function parseColor(input: string): Rgba | undefined {
  const text = input.trim().toLowerCase();
  if (!text) return undefined;
  if (text === "transparent") return { r: 0, g: 0, b: 0, alpha: 0 };
  const named = namedColors.get(text);
  if (named) return parseHex(named);
  const hex = parseHex(text);
  if (hex) return hex;
  const match = /^([a-z-]+)\(([^()]*)\)$/.exec(text);
  if (!match?.[1] || match[2] === undefined) return undefined;
  const args: Argument[] = [];
  for (const token of splitArguments(match[2])) {
    const argument = parseArgument(token);
    if (!argument) return undefined;
    args.push(argument);
  }
  if (args.length < 3 || args.length > 5) return undefined;
  return parseFunction(match[1], args);
}

function toByte(channel: number) {
  return Math.round(clamp(channel, 0, 1) * 255);
}

function formatNumber(value: number, decimals: number) {
  return String(roundTo(value, decimals));
}

function formatPercent(value: number, decimals = 0) {
  return `${formatNumber(value * 100, decimals)}%`;
}

function alphaSuffix(alpha: number, separator: " / " | ", ") {
  return alpha < 1 ? `${separator}${formatNumber(alpha, 3)}` : "";
}

/** `#rrggbb`, or `#rrggbbaa` when the color is translucent. */
export function formatHex(color: Rgba) {
  const mapped = toSrgbGamut(color);
  const bytes = [mapped.r, mapped.g, mapped.b];
  if (mapped.alpha < 1) bytes.push(mapped.alpha);
  return `#${bytes
    .map(function toHexByte(channel) {
      return toByte(channel).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

/** The six-digit hex a native color input accepts, without alpha. */
export function formatOpaqueHex(color: Rgba) {
  return formatHex({ ...color, alpha: 1 });
}

function formatRgb(color: Rgba) {
  const mapped = toSrgbGamut(color);
  const channels = `${toByte(mapped.r)}, ${toByte(mapped.g)}, ${toByte(mapped.b)}`;
  return mapped.alpha < 1
    ? `rgba(${channels}${alphaSuffix(mapped.alpha, ", ")})`
    : `rgb(${channels})`;
}

function formatHsl(color: Rgba) {
  const mapped = toSrgbGamut(color);
  const { h, s, l } = rgbToHsl(mapped);
  const channels = `${formatNumber(h, 1)}, ${formatPercent(s, 1)}, ${formatPercent(l, 1)}`;
  return mapped.alpha < 1
    ? `hsla(${channels}${alphaSuffix(mapped.alpha, ", ")})`
    : `hsl(${channels})`;
}

function formatHsv(color: Rgba) {
  const { h, s, v, alpha } = rgbToHsv(toSrgbGamut(color));
  return `hsv(${formatNumber(h, 1)}, ${formatPercent(s, 1)}, ${formatPercent(v, 1)}${alphaSuffix(alpha, ", ")})`;
}

function formatHwb(color: Rgba) {
  const mapped = toSrgbGamut(color);
  const whiteness = Math.min(mapped.r, mapped.g, mapped.b);
  const blackness = 1 - Math.max(mapped.r, mapped.g, mapped.b);
  return `hwb(${formatNumber(rgbToHsv(mapped).h, 1)} ${formatPercent(whiteness, 1)} ${formatPercent(blackness, 1)}${alphaSuffix(mapped.alpha, " / ")})`;
}

function formatLab(color: Rgba) {
  const { l, a, b } = rgbToLab(color);
  return `lab(${formatNumber(l, 2)} ${formatNumber(a, 2)} ${formatNumber(b, 2)}${alphaSuffix(color.alpha, " / ")})`;
}

function formatLch(color: Rgba) {
  const { l, a, b } = rgbToLab(color);
  const { chroma, hue } = toPolar(a, b);
  return `lch(${formatNumber(l, 2)} ${formatNumber(chroma, 2)} ${formatNumber(hue, 2)}${alphaSuffix(color.alpha, " / ")})`;
}

function formatOklab(color: Rgba) {
  const { l, a, b } = rgbToOklab(color);
  return `oklab(${formatPercent(l, 2)} ${formatNumber(a, 4)} ${formatNumber(b, 4)}${alphaSuffix(color.alpha, " / ")})`;
}

/** `oklch(L% C H)` with lightness as a percentage. */
export function formatOklch(color: Rgba | Oklch) {
  const oklch = "r" in color ? rgbToOklch(color) : color;
  return `oklch(${formatPercent(oklch.l, 2)} ${formatNumber(oklch.c, 4)} ${formatNumber(oklch.h, 2)}${alphaSuffix(oklch.alpha, " / ")})`;
}

/** A naive device CMYK approximation, without a print profile. */
export function rgbToCmyk(color: Rgba) {
  const { r, g, b } = toSrgbGamut(color);
  const key = 1 - Math.max(r, g, b);
  if (key >= 1) return { c: 0, m: 0, y: 0, k: 1 };
  return {
    c: (1 - r - key) / (1 - key),
    m: (1 - g - key) / (1 - key),
    y: (1 - b - key) / (1 - key),
    k: key,
  };
}

function formatCmyk(color: Rgba) {
  const { c, m, y, k } = rgbToCmyk(color);
  return `cmyk(${formatPercent(c)}, ${formatPercent(m)}, ${formatPercent(y)}, ${formatPercent(k)})`;
}

/** Writes a color in a format, mapping it into sRGB first for sRGB-based formats. */
export function formatColor(color: Rgba, format: ColorFormat) {
  switch (format) {
    case "hex":
      return formatHex(color);
    case "rgb":
      return formatRgb(color);
    case "hsl":
      return formatHsl(color);
    case "hsv":
      return formatHsv(color);
    case "hwb":
      return formatHwb(color);
    case "lab":
      return formatLab(color);
    case "lch":
      return formatLch(color);
    case "oklab":
      return formatOklab(color);
    case "oklch":
      return formatOklch(color);
    case "cmyk":
      return formatCmyk(color);
  }
}

/** The CSS named color closest to a color, and how far it is in OKLab. */
export function findNearestNamedColor(color: Rgba) {
  const opaque = { ...toSrgbGamut(color), alpha: 1 };
  let nearest = { name: "black", distance: Number.POSITIVE_INFINITY };
  for (const [name, hex] of namedColors) {
    const candidate = parseHex(hex);
    if (!candidate) continue;
    const distance = deltaEOk(opaque, candidate);
    if (distance < nearest.distance) nearest = { name, distance };
  }
  return nearest;
}

/** WCAG 2 relative luminance of an opaque sRGB color. */
export function relativeLuminance(color: Rgba) {
  const [r, g, b] = rgbToLinear(clipRgb(color));
  return 0.212_6 * r + 0.715_2 * g + 0.072_2 * b;
}

/** Paints a translucent color over an opaque backdrop. */
function compositeOver(foreground: Rgba, backdrop: Rgba): Rgba {
  const alpha = clamp(foreground.alpha, 0, 1);
  return {
    r: foreground.r * alpha + backdrop.r * (1 - alpha),
    g: foreground.g * alpha + backdrop.g * (1 - alpha),
    b: foreground.b * alpha + backdrop.b * (1 - alpha),
    alpha: 1,
  };
}

/** WCAG 2 contrast ratio, from 1 to 21. A translucent foreground is composited over the background. */
export function contrastRatio(foreground: Rgba, background: Rgba) {
  const opaqueBackground = compositeOver(background, { r: 1, g: 1, b: 1, alpha: 1 });
  const first = relativeLuminance(compositeOver(foreground, opaqueBackground));
  const second = relativeLuminance(opaqueBackground);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function apcaLuminance(color: Rgba) {
  const { r, g, b } = clipRgb(color);
  const luminance = 0.212_672_9 * r ** 2.4 + 0.715_152_2 * g ** 2.4 + 0.072_175 * b ** 2.4;
  // oxlint-disable-next-line oxc/approx-constant -- APCA's black-level clamp exponent, not the square root of two
  return luminance < 0.022 ? luminance + (0.022 - luminance) ** 1.414 : luminance;
}

/**
 * APCA lightness contrast (Lc, version 0.0.98G-4g) of text on a background. Positive for dark
 * text on a light background, negative for light text on dark.
 */
export function apcaContrast(text: Rgba, background: Rgba) {
  const opaqueBackground = compositeOver(background, { r: 1, g: 1, b: 1, alpha: 1 });
  const textY = apcaLuminance(compositeOver(text, opaqueBackground));
  const backgroundY = apcaLuminance(opaqueBackground);
  if (Math.abs(backgroundY - textY) < 0.000_5) return 0;
  if (backgroundY > textY) {
    const contrast = (backgroundY ** 0.56 - textY ** 0.57) * 1.14;
    return contrast < 0.1 ? 0 : (contrast - 0.027) * 100;
  }
  const contrast = (backgroundY ** 0.65 - textY ** 0.62) * 1.14;
  return contrast > -0.1 ? 0 : (contrast + 0.027) * 100;
}

export type MixSpace = "srgb" | "oklab";

/** Mixes two colors, `amount` being the share of the second, in sRGB or OKLab. */
export function mixColors(first: Rgba, second: Rgba, amount: number, space: MixSpace = "oklab") {
  const t = clamp(amount, 0, 1);
  const alpha = first.alpha + (second.alpha - first.alpha) * t;
  if (space === "srgb") {
    return {
      r: first.r + (second.r - first.r) * t,
      g: first.g + (second.g - first.g) * t,
      b: first.b + (second.b - first.b) * t,
      alpha,
    };
  }
  const a = rgbToOklab(first);
  const b = rgbToOklab(second);
  return toSrgbGamut(
    oklabToRgb(
      { l: a.l + (b.l - a.l) * t, a: a.a + (b.a - a.a) * t, b: a.b + (b.b - a.b) * t },
      alpha,
    ),
  );
}

/** Black or white, whichever has the stronger APCA contrast on a background. */
export function readableTextColor(background: Rgba): Rgba {
  const white = { r: 1, g: 1, b: 1, alpha: 1 };
  const black = { r: 0, g: 0, b: 0, alpha: 1 };
  return Math.abs(apcaContrast(white, background)) >= Math.abs(apcaContrast(black, background))
    ? white
    : black;
}

/** Converts a parsed color into the HSV a picker edits, keeping `fallbackHue` for grays. */
export function toPickerColor(color: Rgba, fallbackHue = 0): Hsva {
  const hsv = rgbToHsv(toSrgbGamut(color));
  return hsv.s < 1e-4 || hsv.v < 1e-4 ? { ...hsv, h: fallbackHue } : hsv;
}
