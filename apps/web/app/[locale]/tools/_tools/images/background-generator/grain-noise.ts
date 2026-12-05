import type { NoiseDesign } from "./background-design";

/** A small seeded generator, so a seed always draws the same grain. */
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

/** The size of one grain in pixels: higher frequencies give finer grain. */
export function getGrainSize(frequency: number) {
  return 1 + Math.round((100 - Math.min(100, Math.max(1, frequency))) / 25);
}

/** Random RGBA grain whose alpha is the noise opacity, to lay over a base color. */
export function createGrainPixels(noise: NoiseDesign, width: number, height: number) {
  const random = createRandom(noise.seed);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const alpha = Math.round((noise.opacity / 100) * 255);
  for (let index = 0; index < pixels.length; index += 4) {
    const gray = random() * 255;
    pixels[index] = gray;
    pixels[index + 1] = noise.colored ? random() * 255 : gray;
    pixels[index + 2] = noise.colored ? random() * 255 : gray;
    pixels[index + 3] = alpha;
  }
  return pixels;
}
