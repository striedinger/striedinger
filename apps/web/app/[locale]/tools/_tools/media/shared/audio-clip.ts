/** Decoded audio: one buffer of samples from -1 to 1 per channel, all the same length. */
export interface AudioClip {
  channels: Float32Array[];
  sampleRate: number;
}

/** The number of sample frames in a clip, which every channel shares. */
function getClipLength(clip: AudioClip) {
  return clip.channels[0]?.length ?? 0;
}

/** A clip's length in seconds. */
export function getClipDuration(clip: AudioClip) {
  return getClipLength(clip) / clip.sampleRate;
}

/** Averages every channel into one, for analysis that does not care about stereo. */
export function mixToMono(channels: readonly Float32Array[]) {
  const length = channels[0]?.length ?? 0;
  if (channels.length === 1) return channels[0] ?? new Float32Array(0);
  const mono = new Float32Array(length);
  const scale = 1 / Math.max(1, channels.length);
  for (const channel of channels) {
    for (let index = 0; index < length; index += 1) {
      mono[index] = (mono[index] ?? 0) + (channel[index] ?? 0) * scale;
    }
  }
  return mono;
}

/** Converts decibels to a linear gain, such as -6 dB → 0.5. */
export function decibelsToGain(decibels: number) {
  return 10 ** (decibels / 20);
}

/** Converts a linear level to decibels, with silence reported as `-Infinity`. */
export function gainToDecibels(gain: number) {
  return gain > 0 ? 20 * Math.log10(gain) : Number.NEGATIVE_INFINITY;
}
