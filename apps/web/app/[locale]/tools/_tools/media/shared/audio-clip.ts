export interface AudioClip {
  channels: Float32Array[];
  sampleRate: number;
}

function getClipLength(clip: AudioClip) {
  return clip.channels[0]?.length ?? 0;
}

export function getClipDuration(clip: AudioClip) {
  return getClipLength(clip) / clip.sampleRate;
}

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

export function decibelsToGain(decibels: number) {
  return 10 ** (decibels / 20);
}

export function gainToDecibels(gain: number) {
  return gain > 0 ? 20 * Math.log10(gain) : Number.NEGATIVE_INFINITY;
}
