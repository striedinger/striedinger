export type QualityPreset = "small" | "balanced" | "high" | "target";
export type VideoCodecChoice = "avc" | "hevc" | "vp8" | "vp9" | "av1";

export const qualityPresets = ["small", "balanced", "high", "target"] as const;

const bitsPerPixel = { balanced: 0.075, high: 0.13, small: 0.04 } as const;
const codecEfficiency: Readonly<Record<VideoCodecChoice, number>> = {
  av1: 0.55,
  avc: 1,
  hevc: 0.6,
  vp8: 1.1,
  vp9: 0.65,
};

/** The audio bitrate the converter encodes at, in bits per second. */
export const audioBitrate = 128_000;
const minimumVideoBitrate = 80_000;

/** An estimated video bitrate, in bits per second, for a preset at this size and frame rate. */
export function estimateVideoBitrate(
  preset: Exclude<QualityPreset, "target">,
  codec: VideoCodecChoice,
  width: number,
  height: number,
  frameRate: number,
) {
  const motionScaledRate = Math.min(60, Math.max(1, frameRate)) ** 0.75 * 30 ** 0.25;
  return Math.max(
    minimumVideoBitrate,
    Math.round(width * height * motionScaledRate * bitsPerPixel[preset] * codecEfficiency[codec]),
  );
}

/** The video bitrate that lands a file of `targetBytes` over `duration` seconds, audio included. */
export function bitrateForTargetSize(targetBytes: number, duration: number, hasAudio: boolean) {
  if (duration <= 0) return minimumVideoBitrate;
  const totalBits = targetBytes * 8 * 0.97;
  const available = totalBits / duration - (hasAudio ? audioBitrate : 0);
  return Math.max(minimumVideoBitrate, Math.round(available));
}

/** The expected file size, in bytes, for these bitrates over `duration` seconds. */
export function estimateFileSize(videoBitrate: number, duration: number, hasAudio: boolean) {
  return Math.round(((videoBitrate + (hasAudio ? audioBitrate : 0)) * duration) / 8);
}
