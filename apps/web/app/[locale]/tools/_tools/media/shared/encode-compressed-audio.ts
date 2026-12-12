import type {
  AudioSample as MediabunnyAudioSample,
  AudioSampleSource as MediabunnyAudioSampleSource,
} from "mediabunny";

import type { AudioClip } from "./audio-clip";

import { processBatch, range } from "../../../../../../lib/batch";

export type CompressedAudioFormat = "m4a" | "webm";

const formatCodecs = { m4a: "aac", webm: "opus" } as const;

export async function getCompressedAudioFormats(channelCount: number) {
  const { canEncodeAudio } = await import("mediabunny");
  const candidates = ["m4a", "webm"] as const;
  const support = await Promise.all(
    candidates.map(function probe(format) {
      return canEncodeAudio(formatCodecs[format], {
        numberOfChannels: Math.min(2, channelCount),
        sampleRate: 48_000,
      }).catch(function unsupported() {
        return false;
      });
    }),
  );
  return candidates.filter(function isSupported(_, index) {
    return support[index] === true;
  });
}

const chunkFrames = 48_000;

export async function addClipSamples<ClipType extends AudioClip>(
  source: MediabunnyAudioSampleSource,
  clip: Readonly<ClipType>,
  AudioSample: new (options: {
    readonly data: Readonly<Float32Array<ArrayBuffer>>;
    readonly format: "f32-planar";
    readonly numberOfChannels: number;
    readonly sampleRate: number;
    readonly timestamp: number;
  }) => MediabunnyAudioSample,
) {
  const channelCount = Math.min(2, clip.channels.length);
  const length = clip.channels[0]?.length ?? 0;
  for await (const start of processBatch(range(0, length, chunkFrames))) {
    const frames = Math.min(chunkFrames, length - start);
    const data = new Float32Array(frames * channelCount);
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const channel = clip.channels[channelIndex];
      if (channel) data.set(channel.subarray(start, start + frames), channelIndex * frames);
    }
    const sample = new AudioSample({
      data,
      format: "f32-planar",
      numberOfChannels: channelCount,
      sampleRate: clip.sampleRate,
      timestamp: start / clip.sampleRate,
    });

    await source.add(sample);
    sample.close();
  }
}

export async function encodeCompressedAudio<ClipType extends AudioClip>(
  clip: Readonly<ClipType>,
  format: CompressedAudioFormat,
) {
  const {
    AudioSample,
    AudioSampleSource,
    BufferTarget,
    Mp4OutputFormat,
    Output,
    Quality,
    WebMOutputFormat,
  } = await import("mediabunny");
  const target = new BufferTarget();
  const output = new Output({
    format: format === "m4a" ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  });
  const source = new AudioSampleSource({
    codec: formatCodecs[format],
    quality: new Quality("high"),
    transform: format === "webm" && clip.sampleRate !== 48_000 ? { sampleRate: 48_000 } : {},
  });
  output.addAudioTrack(source);
  await output.start();
  await addClipSamples(source, clip, AudioSample);
  source.close();
  await output.finalize();
  return new Blob([target.buffer ?? new ArrayBuffer(0)], {
    type: format === "m4a" ? "audio/mp4" : "audio/webm",
  });
}
