/** An sRGB color with 0–255 channels. */
export type RgbColor = readonly [red: number, green: number, blue: number];

/** A CIELAB color under the D65 white point. */
export type LabColor = readonly [lightness: number, a: number, b: number];

/** Reads `#rgb`, `#rrggbb`, or `#rrggbbaa` (the `#` is optional; alpha is ignored). */
export function parseHexColor(text: string): RgbColor | undefined {
  const hex = text.trim().replace(/^#/, "");
  if (!/^(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(hex)) return undefined;
  const full = hex.length === 3 ? Array.from(hex, doubleCharacter).join("") : hex.slice(0, 6);
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function doubleCharacter(character: string) {
  return character + character;
}

/** Formats a color as lowercase `#rrggbb`. */
export function formatHexColor(color: RgbColor) {
  return `#${color.map(formatHexByte).join("")}`;
}

function formatHexByte(channel: number) {
  return Math.round(Math.min(255, Math.max(0, channel)))
    .toString(16)
    .padStart(2, "0");
}

/** Formats a color as CSS `rgb(r, g, b)`. */
export function formatRgbColor(color: RgbColor) {
  return `rgb(${color.map(Math.round).join(", ")})`;
}

/** Converts sRGB to hue (0–360), saturation (0–100), and lightness (0–100). */
export function rgbToHsl(color: RgbColor): readonly [number, number, number] {
  const [red, green, blue] = color.map(function normalize(channel) {
    return channel / 255;
  }) as [number, number, number];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return [0, 0, lightness * 100];
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  return [(hue * 60 + 360) % 360, saturation * 100, lightness * 100];
}

/** Formats a color as CSS `hsl(h, s%, l%)` with whole numbers. */
export function formatHslColor(color: RgbColor) {
  const [hue, saturation, lightness] = rgbToHsl(color);
  return `hsl(${Math.round(hue)}, ${Math.round(saturation)}%, ${Math.round(lightness)}%)`;
}

/** Decodes one sRGB channel (0–1) to linear light. */
export function srgbToLinear(value: number) {
  return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Encodes one linear-light channel (0–1) as sRGB, clamped to 0–1. */
export function linearToSrgb(value: number) {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped <= 0.003_130_8 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

/** Converts sRGB to CIELAB (D65). */
export function rgbToLab(color: RgbColor): LabColor {
  const [red, green, blue] = color.map(function linearize(channel) {
    return srgbToLinear(channel / 255);
  }) as [number, number, number];
  const x = (0.412_456_4 * red + 0.357_576_1 * green + 0.180_437_5 * blue) / 0.950_47;
  const y = 0.212_672_9 * red + 0.715_152_2 * green + 0.072_175 * blue;
  const z = (0.019_333_9 * red + 0.119_192 * green + 0.950_304_1 * blue) / 1.088_83;
  const fx = labCurve(x);
  const fy = labCurve(y);
  const fz = labCurve(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labCurve(value: number) {
  return value > 216 / 24_389 ? Math.cbrt(value) : ((24_389 / 27) * value + 16) / 116;
}

/** The CIEDE2000 color difference; about 2.3 is the smallest difference most people notice. */
export function deltaE2000(first: LabColor, second: LabColor) {
  const [l1, a1, b1] = first;
  const [l2, a2, b2] = second;
  const chroma1 = Math.hypot(a1, b1);
  const chroma2 = Math.hypot(a2, b2);
  const meanChroma7 = ((chroma1 + chroma2) / 2) ** 7;
  const g = 0.5 * (1 - Math.sqrt(meanChroma7 / (meanChroma7 + 25 ** 7)));
  const a1Prime = a1 * (1 + g);
  const a2Prime = a2 * (1 + g);
  const c1Prime = Math.hypot(a1Prime, b1);
  const c2Prime = Math.hypot(a2Prime, b2);
  const h1Prime = hueAngle(b1, a1Prime);
  const h2Prime = hueAngle(b2, a2Prime);
  const deltaL = l2 - l1;
  const deltaC = c2Prime - c1Prime;
  let deltaHue = 0;
  if (c1Prime * c2Prime !== 0) {
    deltaHue = h2Prime - h1Prime;
    if (deltaHue > 180) deltaHue -= 360;
    else if (deltaHue < -180) deltaHue += 360;
  }
  const deltaH = 2 * Math.sqrt(c1Prime * c2Prime) * Math.sin(toRadians(deltaHue / 2));
  const meanL = (l1 + l2) / 2;
  const meanC = (c1Prime + c2Prime) / 2;
  let meanHue = h1Prime + h2Prime;
  if (c1Prime * c2Prime !== 0) {
    if (Math.abs(h1Prime - h2Prime) <= 180) meanHue /= 2;
    else meanHue = h1Prime + h2Prime < 360 ? (meanHue + 360) / 2 : (meanHue - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos(toRadians(meanHue - 30)) +
    0.24 * Math.cos(toRadians(2 * meanHue)) +
    0.32 * Math.cos(toRadians(3 * meanHue + 6)) -
    0.2 * Math.cos(toRadians(4 * meanHue - 63));
  const deltaTheta = 30 * Math.exp(-(((meanHue - 275) / 25) ** 2));
  const meanC7 = meanC ** 7;
  const rotationC = 2 * Math.sqrt(meanC7 / (meanC7 + 25 ** 7));
  const lightnessOffset = (meanL - 50) ** 2;
  const scaleL = 1 + (0.015 * lightnessOffset) / Math.sqrt(20 + lightnessOffset);
  const scaleC = 1 + 0.045 * meanC;
  const scaleH = 1 + 0.015 * meanC * t;
  const rotation = -Math.sin(toRadians(2 * deltaTheta)) * rotationC;
  const termL = deltaL / scaleL;
  const termC = deltaC / scaleC;
  const termH = deltaH / scaleH;
  return Math.sqrt(termL ** 2 + termC ** 2 + termH ** 2 + rotation * termC * termH);
}

function hueAngle(b: number, aPrime: number) {
  if (b === 0 && aPrime === 0) return 0;
  const degrees = (Math.atan2(b, aPrime) * 180) / Math.PI;
  return degrees < 0 ? degrees + 360 : degrees;
}

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

/** Picks black or white, whichever reads better on the color. */
export function getReadableTextColor(color: RgbColor) {
  const [red, green, blue] = color.map(function linearize(channel) {
    return srgbToLinear(channel / 255);
  }) as [number, number, number];
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
