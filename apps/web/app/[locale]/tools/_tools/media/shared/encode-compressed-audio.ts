import type {
  AudioSample as MediabunnyAudioSample,
  AudioSampleSource as MediabunnyAudioSampleSource,
} from "mediabunny";

import type { AudioClip } from "./audio-clip";

export type CompressedAudioFormat = "m4a" | "webm";

const formatCodecs = { m4a: "aac", webm: "opus" } as const;

/** The compressed formats this browser can encode a clip with this channel count into. */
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

/**
 * Feeds a clip to an audio source in one-second chunks of planar float samples, waiting for the
 * encoder between chunks. Pass Mediabunny's `AudioSample` class, which callers load lazily.
 */
export async function addClipSamples(
  source: MediabunnyAudioSampleSource,
  clip: AudioClip,
  AudioSample: typeof MediabunnyAudioSample,
) {
  const channelCount = Math.min(2, clip.channels.length);
  const length = clip.channels[0]?.length ?? 0;
  for (let start = 0; start < length; start += chunkFrames) {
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
    // oxlint-disable-next-line no-await-in-loop -- Waiting for each chunk respects the encoder's backpressure.
    await source.add(sample);
    sample.close();
  }
}

/** Encodes a clip as AAC in an M4A file or as Opus in a WebM file, at a high-quality bitrate. */
export async function encodeCompressedAudio(clip: AudioClip, format: CompressedAudioFormat) {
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
