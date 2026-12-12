import type { AudioClip } from "./audio-clip";
import type { CompressedAudioFormat } from "./encode-compressed-audio";
import type { WavBitDepth } from "./wav";

import { localSamples } from "../../../../../../lib/array-buffers";
import { encodeWav } from "./wav";

export type AudioExportFormat = "wav" | CompressedAudioFormat;

export interface AudioExportSettings {
  readonly bitDepth: WavBitDepth;
  readonly format: AudioExportFormat;
  readonly sampleRate: number | null;
}

export const exportSampleRates = [
  8000, 11_025, 16_000, 22_050, 32_000, 44_100, 48_000, 88_200, 96_000,
] as const;

export const defaultAudioExportSettings: AudioExportSettings = {
  bitDepth: 16,
  format: "wav",
  sampleRate: null,
};

async function convertSampleRate<ClipType extends AudioClip>(
  clip: Readonly<ClipType>,
  sampleRate: number,
): Promise<AudioClip> {
  if (sampleRate === clip.sampleRate) return clip;
  const length = clip.channels[0]?.length ?? 0;
  const channelCount = Math.max(1, clip.channels.length);
  const context = new OfflineAudioContext(
    channelCount,
    Math.max(1, Math.round((length * sampleRate) / clip.sampleRate)),
    sampleRate,
  );
  const buffer = context.createBuffer(channelCount, Math.max(1, length), clip.sampleRate);
  for (const [index, channel] of clip.channels.entries()) {
    buffer.copyToChannel(localSamples(channel), index);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  const rendered = await context.startRendering();
  return {
    channels: Array.from({ length: rendered.numberOfChannels }, function copyChannel(_, index) {
      return rendered.getChannelData(index).slice();
    }),
    sampleRate,
  };
}

export async function exportAudioClip<ClipType extends AudioClip>(
  clip: Readonly<ClipType>,
  settings: AudioExportSettings,
) {
  if (settings.format !== "wav") {
    const { encodeCompressedAudio } = await import("./encode-compressed-audio");
    const prepared =
      settings.sampleRate === null ? clip : await convertSampleRate(clip, settings.sampleRate);
    return encodeCompressedAudio(prepared, settings.format);
  }
  const prepared =
    settings.sampleRate === null ? clip : await convertSampleRate(clip, settings.sampleRate);
  return encodeWav(prepared, settings.bitDepth);
}
