import { mixToMono } from "./audio-clip";

interface WsolaOptions {
  /** The length of each overlapped frame in seconds. */
  frameSeconds?: number;
  /** How far, in seconds, a frame may move to line up with the previous one. */
  toleranceSeconds?: number;
}

const correlationStride = 4;

/**
 * Changes the tempo of audio without changing its pitch with WSOLA (waveform similarity
 * overlap-add): frames are read at `tempo` times the speed they are written, and each frame is
 * nudged within a small tolerance to where its waveform best continues the previous one, so
 * the overlaps stay in phase. Every channel uses the same frame positions, which keeps stereo
 * images intact. The output is `length / tempo` samples long.
 */
export function timeStretch(
  channels: readonly Float32Array[],
  tempo: number,
  sampleRate: number,
  { frameSeconds = 0.04, toleranceSeconds = 0.012 }: WsolaOptions = {},
) {
  if (!(tempo > 0) || !Number.isFinite(tempo)) throw new RangeError("Tempo must be positive");
  const inputLength = channels[0]?.length ?? 0;
  const outputLength = Math.round(inputLength / tempo);
  if (Math.abs(tempo - 1) < 1e-6 || inputLength === 0) {
    return channels.map(function copyChannel(channel) {
      return channel.slice(0, outputLength);
    });
  }
  const frameLength = Math.max(64, 2 * Math.round((frameSeconds * sampleRate) / 2));
  const synthesisHop = frameLength / 2;
  const analysisHop = synthesisHop * tempo;
  const tolerance = Math.max(1, Math.round(toleranceSeconds * sampleRate));
  const hannWindow = new Float32Array(frameLength);
  for (let index = 0; index < frameLength; index += 1) {
    hannWindow[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / frameLength);
  }
  const guide = mixToMono(channels);
  const outputs = channels.map(function createOutput() {
    return new Float32Array(outputLength + frameLength);
  });
  const weights = new Float32Array(outputLength + frameLength);
  const frameCount = Math.ceil(outputLength / synthesisHop) + 1;
  let previousStart = 0;

  for (let frame = 0; frame < frameCount; frame += 1) {
    const outputStart = frame * synthesisHop;
    const nominal = Math.round(frame * analysisHop);
    const start =
      frame === 0
        ? 0
        : findBestStart(guide, previousStart + synthesisHop, nominal, tolerance, synthesisHop);
    for (let index = 0; index < frameLength; index += 1) {
      const weight = hannWindow[index] ?? 0;
      const outputIndex = outputStart + index;
      weights[outputIndex] = (weights[outputIndex] ?? 0) + weight;
      const inputIndex = start + index;
      if (inputIndex < 0 || inputIndex >= inputLength) continue;
      for (const [channelIndex, channel] of channels.entries()) {
        const output = outputs[channelIndex];
        if (output)
          output[outputIndex] = (output[outputIndex] ?? 0) + (channel[inputIndex] ?? 0) * weight;
      }
    }
    previousStart = start;
  }

  return outputs.map(function normalize(output) {
    const result = new Float32Array(outputLength);
    for (let index = 0; index < outputLength; index += 1) {
      const weight = weights[index] ?? 0;
      result[index] = weight > 1e-3 ? (output[index] ?? 0) / weight : (output[index] ?? 0);
    }
    return result;
  });
}

/**
 * Finds the start near `nominal` whose first half best matches the samples that naturally
 * follow the previous frame, measured coarsely and then refined sample by sample.
 */
function findBestStart(
  guide: Float32Array,
  naturalStart: number,
  nominal: number,
  tolerance: number,
  overlapLength: number,
) {
  const lowest = Math.max(0, nominal - tolerance);
  const highest = Math.min(guide.length - overlapLength, nominal + tolerance);
  if (highest <= lowest) return Math.max(0, Math.min(nominal, guide.length - 1));
  let best = Math.min(Math.max(nominal, lowest), highest);
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let candidate = lowest; candidate <= highest; candidate += 2) {
    const score = correlate(guide, naturalStart, candidate, overlapLength, correlationStride);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  const coarseBest = best;
  bestScore = Number.NEGATIVE_INFINITY;
  for (
    let candidate = Math.max(lowest, coarseBest - 2);
    candidate <= Math.min(highest, coarseBest + 2);
    candidate += 1
  ) {
    const score = correlate(guide, naturalStart, candidate, overlapLength, 1);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function correlate(
  guide: Float32Array,
  referenceStart: number,
  candidateStart: number,
  length: number,
  stride: number,
) {
  let sum = 0;
  let energy = 0;
  for (let offset = 0; offset < length; offset += stride) {
    const reference = guide[referenceStart + offset] ?? 0;
    const candidate = guide[candidateStart + offset] ?? 0;
    sum += reference * candidate;
    energy += candidate * candidate;
  }
  return energy > 0 ? sum / Math.sqrt(energy) : 0;
}
