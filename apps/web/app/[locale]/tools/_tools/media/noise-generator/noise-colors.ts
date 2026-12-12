export const noiseColors = ["white", "pink", "brown", "blue", "violet"] as const;
export type NoiseColor = (typeof noiseColors)[number];

const targetRms = 0.2;

function generateNoise(color: NoiseColor, length: number, random: () => number = Math.random) {
  const output = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let brown = 0;
  let previous = 0;
  for (let index = 0; index < length; index += 1) {
    const white = random() * 2 - 1;
    let value = white;
    if (color === "pink" || color === "blue") {
      b0 = 0.998_86 * b0 + white * 0.055_517_9;
      b1 = 0.993_32 * b1 + white * 0.075_075_9;
      b2 = 0.969 * b2 + white * 0.153_852;
      b3 = 0.8665 * b3 + white * 0.310_485_6;
      b4 = 0.55 * b4 + white * 0.532_952_2;
      b5 = -0.7616 * b5 - white * 0.016_898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115_926;
      value = color === "pink" ? pink : pink - previous;
      previous = pink;
    } else if (color === "brown") {
      brown = (brown + 0.02 * white) / 1.02;
      value = brown;
    } else if (color === "violet") {
      value = white - previous;
      previous = white;
    }
    output[index] = value;
  }
  let sum = 0;
  for (const value of output) sum += value * value;
  const rms = Math.sqrt(sum / Math.max(1, length));
  const scale = rms > 0 ? targetRms / rms : 0;
  for (let index = 0; index < length; index += 1) {
    output[index] = Math.max(-1, Math.min(1, (output[index] ?? 0) * scale));
  }
  return output;
}

export function generateLoopableNoise(
  color: NoiseColor,
  length: number,
  fadeLength: number,
  random: () => number = Math.random,
) {
  const source = generateNoise(color, length + fadeLength, random);
  const output = source.slice(0, length);
  for (let index = 0; index < fadeLength; index += 1) {
    const progress = index / fadeLength;
    output[index] =
      (source[index] ?? 0) * Math.sin((Math.PI / 2) * progress) +
      (source[length + index] ?? 0) * Math.cos((Math.PI / 2) * progress);
  }
  return output;
}

export function warmthToCutoff(warmth: number) {
  return 20_000 * (400 / 20_000) ** Math.min(1, Math.max(0, warmth));
}
