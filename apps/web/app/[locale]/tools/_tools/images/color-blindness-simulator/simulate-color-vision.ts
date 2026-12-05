import {
  deltaE2000,
  linearToSrgb,
  rgbToLab,
  srgbToLinear,
  type RgbColor,
} from "../generators-shared/color-math";

export const visionTypes = [
  "protanopia",
  "protanomaly",
  "deuteranopia",
  "deuteranomaly",
  "tritanopia",
  "tritanomaly",
  "achromatopsia",
  "achromatomaly",
] as const;

export type VisionType = (typeof visionTypes)[number];

type Matrix = readonly number[];

/**
 * Machado, Oliveira, and Fernandes (2009) simulation matrices for severities 0.0 to 1.0 in steps
 * of 0.1, applied to linear RGB. Index 10 is the full dichromacy.
 */
const machadoMatrices: Readonly<Record<"protan" | "deutan" | "tritan", readonly Matrix[]>> = {
  protan: [
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [
      0.856_167, 0.182_038, -0.038_205, 0.029_342, 0.955_115, 0.015_544, -0.002_88, -0.001_563,
      1.004_443,
    ],
    [
      0.734_766, 0.334_872, -0.069_637, 0.051_84, 0.919_198, 0.028_963, -0.004_928, -0.004_209,
      1.009_137,
    ],
    [
      0.630_323, 0.465_641, -0.095_964, 0.069_181, 0.890_046, 0.040_773, -0.006_308, -0.007_724,
      1.014_032,
    ],
    [
      0.539_009, 0.579_343, -0.118_352, 0.082_546, 0.866_121, 0.051_332, -0.007_136, -0.011_959,
      1.019_095,
    ],
    [
      0.458_064, 0.679_578, -0.137_642, 0.092_785, 0.846_313, 0.060_902, -0.007_494, -0.016_807,
      1.024_301,
    ],
    [
      0.385_45, 0.769_005, -0.154_455, 0.100_526, 0.829_802, 0.069_673, -0.007_442, -0.022_19,
      1.029_632,
    ],
    [
      0.319_627, 0.849_633, -0.169_261, 0.106_241, 0.815_969, 0.077_79, -0.007_025, -0.028_051,
      1.035_076,
    ],
    [
      0.259_411, 0.923_008, -0.182_42, 0.110_296, 0.804_34, 0.085_364, -0.006_276, -0.034_346,
      1.040_622,
    ],
    [
      0.203_876, 0.990_338, -0.194_214, 0.112_975, 0.794_542, 0.092_483, -0.005_222, -0.041_043,
      1.046_265,
    ],
    [
      0.152_286, 1.052_583, -0.204_868, 0.114_503, 0.786_281, 0.099_216, -0.003_882, -0.048_116,
      1.051_998,
    ],
  ],
  deutan: [
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [
      0.866_435, 0.177_704, -0.044_139, 0.049_567, 0.939_063, 0.011_37, -0.003_453, 0.007_233,
      0.996_22,
    ],
    [
      0.760_729, 0.319_078, -0.079_807, 0.090_568, 0.889_315, 0.020_117, -0.006_027, 0.013_325,
      0.992_702,
    ],
    [
      0.675_425, 0.433_85, -0.109_275, 0.125_303, 0.847_755, 0.026_942, -0.007_95, 0.018_572,
      0.989_378,
    ],
    [
      0.605_511, 0.528_56, -0.134_071, 0.155_318, 0.812_366, 0.032_316, -0.009_376, 0.023_176,
      0.986_2,
    ],
    [
      0.547_494, 0.607_765, -0.155_259, 0.181_692, 0.781_742, 0.036_566, -0.010_41, 0.027_275,
      0.983_136,
    ],
    [
      0.498_864, 0.674_741, -0.173_604, 0.205_199, 0.754_872, 0.039_929, -0.011_131, 0.030_969,
      0.980_162,
    ],
    [
      0.457_771, 0.731_899, -0.189_67, 0.226_409, 0.731_012, 0.042_579, -0.011_595, 0.034_333,
      0.977_261,
    ],
    [
      0.422_823, 0.781_057, -0.203_881, 0.245_752, 0.709_602, 0.044_646, -0.011_843, 0.037_423,
      0.974_421,
    ],
    [
      0.392_952, 0.823_61, -0.216_562, 0.263_559, 0.690_21, 0.046_232, -0.011_91, 0.040_281,
      0.971_63,
    ],
    [
      0.367_322, 0.860_646, -0.227_968, 0.280_085, 0.672_501, 0.047_413, -0.011_82, 0.042_94,
      0.968_881,
    ],
  ],
  tritan: [
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [
      0.926_67, 0.092_514, -0.019_184, 0.021_191, 0.964_503, 0.014_306, 0.008_437, 0.054_813,
      0.936_75,
    ],
    [0.895_72, 0.133_33, -0.029_05, 0.029_997, 0.945_4, 0.024_603, 0.013_027, 0.104_707, 0.882_266],
    [
      0.905_871, 0.127_791, -0.033_662, 0.026_856, 0.941_251, 0.031_893, 0.013_41, 0.148_296,
      0.838_294,
    ],
    [
      0.948_035, 0.089_49, -0.037_526, 0.014_364, 0.946_792, 0.038_844, 0.010_853, 0.193_991,
      0.795_156,
    ],
    [
      1.017_277, 0.027_029, -0.044_306, -0.006_113, 0.958_479, 0.047_634, 0.006_379, 0.248_708,
      0.744_913,
    ],
    [
      1.104_996, -0.046_633, -0.058_363, -0.032_137, 0.971_635, 0.060_503, 0.001_336, 0.317_922,
      0.680_742,
    ],
    [
      1.193_214, -0.109_812, -0.083_402, -0.058_496, 0.979_41, 0.079_086, -0.002_346, 0.403_492,
      0.598_854,
    ],
    [
      1.257_728, -0.139_648, -0.118_081, -0.078_003, 0.975_409, 0.102_594, -0.003_316, 0.501_214,
      0.502_102,
    ],
    [
      1.278_864, -0.125_333, -0.153_531, -0.084_748, 0.957_674, 0.127_074, -0.000_989, 0.601_151,
      0.399_838,
    ],
    [
      1.255_528, -0.076_749, -0.178_779, -0.078_411, 0.930_809, 0.147_602, 0.004_733, 0.691_367,
      0.303_9,
    ],
  ],
};

const identity: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const luminance: Matrix = [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722];

function mixMatrices(from: Matrix, to: Matrix, amount: number): Matrix {
  return from.map(function mixEntry(value, index) {
    return value + ((to[index] ?? 0) - value) * amount;
  });
}

function interpolateMachado(table: readonly Matrix[], severity: number) {
  const position = Math.min(1, Math.max(0, severity)) * 10;
  const lower = Math.floor(position);
  const upper = Math.min(10, lower + 1);
  return mixMatrices(table[lower] ?? identity, table[upper] ?? identity, position - lower);
}

/**
 * The linear-RGB matrix for a color vision deficiency. Severity, from 0 to 1, applies to the
 * anomalous types; the "-opia" types are always complete. Achromatopsia is not part of
 * Machado's model, so it uses Rec. 709 luminance, and achromatomaly mixes it with the original.
 */
export function getVisionMatrix(type: VisionType, severity: number): Matrix {
  switch (type) {
    case "protanopia":
      return interpolateMachado(machadoMatrices.protan, 1);
    case "protanomaly":
      return interpolateMachado(machadoMatrices.protan, severity);
    case "deuteranopia":
      return interpolateMachado(machadoMatrices.deutan, 1);
    case "deuteranomaly":
      return interpolateMachado(machadoMatrices.deutan, severity);
    case "tritanopia":
      return interpolateMachado(machadoMatrices.tritan, 1);
    case "tritanomaly":
      return interpolateMachado(machadoMatrices.tritan, severity);
    case "achromatopsia":
      return luminance;
    case "achromatomaly":
      return mixMatrices(identity, luminance, severity);
  }
}

/** Shows how one color looks to someone with the deficiency the matrix models. */
export function simulateColor(color: RgbColor, matrix: Matrix): RgbColor {
  const [red, green, blue] = color.map(function linearize(channel) {
    return srgbToLinear(channel / 255);
  }) as [number, number, number];
  return [0, 1, 2].map(function applyRow(row) {
    const value =
      (matrix[row * 3] ?? 0) * red +
      (matrix[row * 3 + 1] ?? 0) * green +
      (matrix[row * 3 + 2] ?? 0) * blue;
    return Math.round(linearToSrgb(value) * 255);
  }) as unknown as RgbColor;
}

const toLinear = Float32Array.from({ length: 256 }, function decode(_, index) {
  return srgbToLinear(index / 255);
});
const encodeSteps = 16_384;
const toSrgb = Uint8ClampedArray.from({ length: encodeSteps + 1 }, function encode(_, index) {
  return Math.round(linearToSrgb(index / encodeSteps) * 255);
});

/** Applies a deficiency matrix to RGBA pixels in place, leaving alpha untouched. */
export function simulatePixels(pixels: Uint8ClampedArray, matrix: Matrix) {
  const [m0 = 1, m1 = 0, m2 = 0, m3 = 0, m4 = 1, m5 = 0, m6 = 0, m7 = 0, m8 = 1] = matrix;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = toLinear[pixels[index] ?? 0] ?? 0;
    const green = toLinear[pixels[index + 1] ?? 0] ?? 0;
    const blue = toLinear[pixels[index + 2] ?? 0] ?? 0;
    pixels[index] = encodeLinear(m0 * red + m1 * green + m2 * blue);
    pixels[index + 1] = encodeLinear(m3 * red + m4 * green + m5 * blue);
    pixels[index + 2] = encodeLinear(m6 * red + m7 * green + m8 * blue);
  }
  return pixels;
}

function encodeLinear(value: number) {
  const step = Math.round(Math.min(1, Math.max(0, value)) * encodeSteps);
  return toSrgb[step] ?? 0;
}

export interface ConfusablePair {
  /** The CIEDE2000 difference between the two simulated colors. */
  difference: number;
  first: number;
  second: number;
}

/**
 * Finds the color pairs that are easy to tell apart with typical vision (ΔE00 of at least the
 * threshold) but not under the deficiency, sorted from the hardest to distinguish.
 */
export function findConfusablePairs(
  colors: readonly RgbColor[],
  type: VisionType,
  severity: number,
  threshold = 10,
): ConfusablePair[] {
  const matrix = getVisionMatrix(type, severity);
  const original = colors.map(rgbToLab);
  const simulated = colors.map(function simulateLab(color) {
    return rgbToLab(simulateColor(color, matrix));
  });
  const pairs: ConfusablePair[] = [];
  for (let first = 0; first < colors.length; first += 1) {
    for (let second = first + 1; second < colors.length; second += 1) {
      const originalLabs = [original[first], original[second]];
      const simulatedLabs = [simulated[first], simulated[second]];
      const [originalFirst, originalSecond] = originalLabs;
      const [simulatedFirst, simulatedSecond] = simulatedLabs;
      if (!originalFirst || !originalSecond || !simulatedFirst || !simulatedSecond) continue;
      if (deltaE2000(originalFirst, originalSecond) < threshold) continue;
      const difference = deltaE2000(simulatedFirst, simulatedSecond);
      if (difference < threshold) pairs.push({ difference, first, second });
    }
  }
  return pairs.toSorted(function byDifference(left, right) {
    return left.difference - right.difference;
  });
}
