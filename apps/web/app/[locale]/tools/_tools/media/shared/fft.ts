/**
 * Transforms `real` and `imaginary` in place with an iterative radix-2 Cooley–Tukey FFT. Both
 * arrays must have the same power-of-two length.
 */
export function fft(real: Float64Array, imaginary: Float64Array) {
  const size = real.length;
  if (size !== imaginary.length || size === 0 || (size & (size - 1)) !== 0) {
    throw new RangeError("FFT size must be a power of two");
  }
  for (let index = 1, reversed = 0; index < size; index += 1) {
    let bit = size >> 1;
    while ((reversed & bit) !== 0) {
      reversed ^= bit;
      bit >>= 1;
    }
    reversed ^= bit;
    if (index < reversed) {
      const swapReal = real[index] ?? 0;
      real[index] = real[reversed] ?? 0;
      real[reversed] = swapReal;
      const swapImaginary = imaginary[index] ?? 0;
      imaginary[index] = imaginary[reversed] ?? 0;
      imaginary[reversed] = swapImaginary;
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    const stepReal = Math.cos(angle);
    const stepImaginary = Math.sin(angle);
    const half = length >> 1;
    for (let start = 0; start < size; start += length) {
      let twiddleReal = 1;
      let twiddleImaginary = 0;
      for (let offset = 0; offset < half; offset += 1) {
        const even = start + offset;
        const odd = even + half;
        const oddReal = real[odd] ?? 0;
        const oddImaginary = imaginary[odd] ?? 0;
        const productReal = oddReal * twiddleReal - oddImaginary * twiddleImaginary;
        const productImaginary = oddReal * twiddleImaginary + oddImaginary * twiddleReal;
        const evenReal = real[even] ?? 0;
        const evenImaginary = imaginary[even] ?? 0;
        real[odd] = evenReal - productReal;
        imaginary[odd] = evenImaginary - productImaginary;
        real[even] = evenReal + productReal;
        imaginary[even] = evenImaginary + productImaginary;
        const nextTwiddleReal = twiddleReal * stepReal - twiddleImaginary * stepImaginary;
        twiddleImaginary = twiddleReal * stepImaginary + twiddleImaginary * stepReal;
        twiddleReal = nextTwiddleReal;
      }
    }
  }
}

/** A Hann window of the given length, which tapers frames before an FFT to reduce leakage. */
export function createHannWindow(size: number) {
  const hann = new Float64Array(size);
  for (let index = 0; index < size; index += 1) {
    hann[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size);
  }
  return hann;
}
