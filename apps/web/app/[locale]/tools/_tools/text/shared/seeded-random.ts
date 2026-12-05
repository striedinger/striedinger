/** Draws a 32-bit seed from the platform's cryptographic random source. */
export function createRandomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

/**
 * Returns a deterministic SplitMix32 generator for a seed, so a shuffle or generated text stays
 * put while typing and changes only when a new seed is drawn.
 */
export function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x9e_37_79_b9) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 16), 0x85_eb_ca_6b);
    value = Math.imul(value ^ (value >>> 13), 0xc2_b2_ae_35);
    value ^= value >>> 16;
    return (value >>> 0) / 4_294_967_296;
  };
}
