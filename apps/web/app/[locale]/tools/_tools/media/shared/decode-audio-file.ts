import type { AudioClip } from "./audio-clip";

/** About 20 minutes of 48 kHz stereo, which keeps decoded audio within a phone's memory. */
const maximumDecodedSamples = 120_000_000;

export class AudioTooLongError extends Error {}
export class NoAudioError extends Error {}

const decodeAudioDataLimitBytes = 300_000_000;

/**
 * Decodes the audio of any audio or video file into a clip at its own sample rate. The
 * browser's decoder handles the common formats; containers it cannot open, such as MKV in
 * Safari, or very large videos, are read with Mediabunny, which streams the file instead of
 * loading all of it.
 */
export async function decodeAudioFile(file: File, signal?: AbortSignal): Promise<AudioClip> {
  const mediabunny = await import("mediabunny");
  const input = new mediabunny.Input({
    formats: mediabunny.ALL_FORMATS,
    source: new mediabunny.BlobSource(file),
  });
  try {
    const track = await input.getPrimaryAudioTrack().catch(function unreadable() {
      return null;
    });
    if (track) {
      const [sampleRate, channelCount, duration] = await Promise.all([
        track.getSampleRate(),
        track.getNumberOfChannels(),
        track.computeDuration(),
      ]);
      if (duration * sampleRate * channelCount > maximumDecodedSamples)
        throw new AudioTooLongError();
      const hasVideo = (await input.getPrimaryVideoTrack()) !== null;
      if (file.size < decodeAudioDataLimitBytes && !hasVideo) {
        const decoded = await decodeWithWebAudio(file, sampleRate).catch(function useMediabunny() {
          return null;
        });
        if (decoded) return decoded;
      }
      if (await track.canDecode()) {
        return await decodeWithMediabunny(
          mediabunny,
          track,
          sampleRate,
          channelCount,
          duration,
          signal,
        );
      }
    }
  } finally {
    input.dispose();
  }
  if (file.size >= decodeAudioDataLimitBytes) throw new NoAudioError();
  const decoded = await decodeWithWebAudio(file, 48_000).catch(function noAudio() {
    return null;
  });
  if (!decoded) throw new NoAudioError();
  if (decoded.channels.length * (decoded.channels[0]?.length ?? 0) > maximumDecodedSamples) {
    throw new AudioTooLongError();
  }
  return decoded;
}

async function decodeWithWebAudio(file: File, sampleRate: number): Promise<AudioClip> {
  const context = new OfflineAudioContext(1, 1, Math.min(96_000, Math.max(8000, sampleRate)));
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  return {
    channels: Array.from({ length: buffer.numberOfChannels }, function copyChannel(_, index) {
      return buffer.getChannelData(index).slice();
    }),
    sampleRate: buffer.sampleRate,
  };
}

async function decodeWithMediabunny(
  mediabunny: typeof import("mediabunny"),
  track: import("mediabunny").InputAudioTrack,
  sampleRate: number,
  channelCount: number,
  duration: number,
  signal: AbortSignal | undefined,
): Promise<AudioClip> {
  const firstTimestamp = await track.getFirstTimestamp().catch(function startAtZero() {
    return 0;
  });
  const length = Math.ceil(Math.max(0, duration - Math.max(0, firstTimestamp)) * sampleRate);
  const channels = Array.from({ length: channelCount }, function createChannel() {
    return new Float32Array(length);
  });
  let scratch = new Float32Array(0);
  for await (const sample of new mediabunny.AudioSampleSink(track).samples()) {
    if (signal?.aborted === true) {
      sample.close();
      throw new DOMException("Aborted", "AbortError");
    }
    const frames = sample.numberOfFrames;
    if (scratch.length < frames) scratch = new Float32Array(frames);
    const offset = Math.round((sample.timestamp - Math.max(0, firstTimestamp)) * sampleRate);
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const target = channels[channelIndex];
      if (!target) continue;
      sample.copyTo(scratch, {
        format: "f32-planar",
        frameCount: frames,
        planeIndex: Math.min(channelIndex, sample.numberOfChannels - 1),
      });
      const start = Math.max(0, offset);
      const skip = start - offset;
      const count = Math.min(frames - skip, length - start);
      if (count > 0) target.set(scratch.subarray(skip, skip + count), start);
    }
    sample.close();
  }
  return { channels, sampleRate };
}
