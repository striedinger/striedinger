const zeroCrossings = 16;
const tableResolution = 512;

/** One side of a Blackman-windowed sinc kernel, sampled finely so lookups can interpolate. */
const kernelTable = createKernelTable();

function createKernelTable() {
  const length = zeroCrossings * tableResolution + 2;
  const table = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const position = index / tableResolution;
    if (position >= zeroCrossings) continue;
    const sinc = position === 0 ? 1 : Math.sin(Math.PI * position) / (Math.PI * position);
    const phase = Math.PI * (position / zeroCrossings + 1);
    const blackman = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
    table[index] = sinc * blackman;
  }
  return table;
}

function kernelAt(position: number) {
  const scaled = Math.abs(position) * tableResolution;
  const index = Math.floor(scaled);
  if (index >= zeroCrossings * tableResolution) return 0;
  const fraction = scaled - index;
  const current = kernelTable[index] ?? 0;
  return current + ((kernelTable[index + 1] ?? 0) - current) * fraction;
}

/**
 * Resamples one channel by `ratio` (output rate ÷ input rate) with band-limited sinc
 * interpolation. When the rate goes down, the kernel widens to filter out frequencies the new
 * rate cannot hold, so nothing aliases.
 */
export function resampleChannel(input: Float32Array, ratio: number) {
  if (!(ratio > 0) || !Number.isFinite(ratio)) throw new RangeError("Ratio must be positive");
  const outputLength = Math.max(0, Math.round(input.length * ratio));
  const output = new Float32Array(outputLength);
  if (ratio === 1) {
    output.set(input.subarray(0, outputLength));
    return output;
  }
  const cutoff = Math.min(1, ratio);
  const halfWidth = zeroCrossings / cutoff;
  const step = 1 / ratio;
  const lastIndex = input.length - 1;
  for (let outputIndex = 0; outputIndex < outputLength; outputIndex += 1) {
    const center = outputIndex * step;
    const first = Math.max(0, Math.ceil(center - halfWidth));
    const last = Math.min(lastIndex, Math.floor(center + halfWidth));
    let sum = 0;
    let weightSum = 0;
    for (let index = first; index <= last; index += 1) {
      const weight = kernelAt((index - center) * cutoff);
      sum += (input[index] ?? 0) * weight;
      weightSum += weight;
    }
    output[outputIndex] = weightSum === 0 ? 0 : sum / weightSum;
  }
  return output;
}

/** Resamples every channel of a clip to a new rate. */
export function resampleChannels(channels: readonly Float32Array[], ratio: number) {
  return channels.map(function resampleOne(channel) {
    return resampleChannel(channel, ratio);
  });
}
