import type { InputAudioTrack, VideoSample } from "mediabunny";

import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";

import type { AudioClip } from "../shared/audio-clip";
import type { QualityPreset, VideoCodecChoice } from "./estimate-video-size";
import type { CropRectangle, Rotation } from "./video-geometry";

import { consumeResult } from "../../../../../../lib/consume-result";
import { addClipSamples } from "../shared/encode-compressed-audio";
import { timeStretch } from "../shared/wsola";
import { audioBitrate } from "./estimate-video-size";

interface ConvertRequest {
  readonly container: "mp4" | "webm";
  readonly crop: CropRectangle | null;
  readonly file: File;
  readonly flip: boolean;
  readonly height: number;
  readonly kind: "convert";
  readonly mute: boolean;
  readonly quality: Exclude<QualityPreset, "target">;
  readonly rotation: Rotation;
  readonly speed: number;
  readonly trim: { readonly end: number; readonly start: number };
  readonly videoBitrate: number | null;
  readonly videoCodec: VideoCodecChoice;
  readonly width: number;
}

export type ConvertCommand = ConvertRequest | { readonly kind: "cancel" };

export type ConvertReply =
  | { readonly kind: "progress"; readonly progress: number }
  | { readonly audioDropped: boolean; readonly blob: Blob; readonly kind: "done" }
  | { readonly kind: "canceled" }
  | { readonly kind: "error" };

const qualityLevels = { balanced: "medium", high: "high", small: "low" } as const;
const maximumStretchedSamples = 60_000_000;
const maximumOutputFrameRate = 60;

let activeConversion: Conversion | null = null;
let isCanceled = false;

function wasCanceled() {
  return isCanceled;
}

function reply(message: ConvertReply) {
  self.postMessage(message, []);
}

async function decodeAudioRange<TrackType extends InputAudioTrack>(
  track: Readonly<TrackType>,
  start: number,
  end: number,
) {
  const sampleRate = await track.getSampleRate();
  const channelCount = Math.min(2, await track.getNumberOfChannels());
  const totalFrames = Math.ceil((end - start) * sampleRate);
  if (totalFrames * channelCount > maximumStretchedSamples) return null;
  const channels = Array.from({ length: channelCount }, function createChannel() {
    return new Float32Array(totalFrames);
  });
  for await (const sample of new AudioSampleSink(track).samples(start, end)) {
    if (wasCanceled()) {
      sample.close();
      throw new ConversionCanceledError();
    }
    const offset = Math.round((sample.timestamp - start) * sampleRate);
    for (const [channelIndex, channel] of channels.entries()) {
      const plane = new Float32Array(sample.numberOfFrames);
      sample.copyTo(plane, {
        format: "f32-planar",
        planeIndex: Math.min(channelIndex, sample.numberOfChannels - 1),
      });
      const skip = Math.max(0, -offset);
      const writable = Math.min(plane.length - skip, totalFrames - Math.max(0, offset));
      if (writable > 0) channel.set(plane.subarray(skip, skip + writable), Math.max(0, offset));
    }
    sample.close();
  }
  return { channels, sampleRate } satisfies AudioClip;
}

function createRetimer(request: ConvertRequest) {
  let timeOffset: number | null = null;
  let lastKeptTime = Number.NEGATIVE_INFINITY;
  const minimumGap = 1 / maximumOutputFrameRate - 1e-4;
  return function retime<SampleType extends VideoSample>(sample: Readonly<SampleType>) {
    timeOffset ??= sample.timestamp < request.trim.start - 0.25 ? 0 : request.trim.start;
    const timestamp = (sample.timestamp - timeOffset) / request.speed;
    if (timestamp - lastKeptTime < minimumGap) return null;
    lastKeptTime = timestamp;
    sample.setTimestamp(timestamp);
    sample.setDuration(sample.duration / request.speed);
    return sample;
  };
}

async function convert(request: ConvertRequest) {
  isCanceled = false;
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(request.file) });
  const target = new BufferTarget();
  const isMp4 = request.container === "mp4";
  const output = new Output({
    format: isMp4 ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target,
  });
  try {
    const audioCodec = isMp4 ? "aac" : "opus";
    const audioTrack = request.mute ? null : await input.getPrimaryAudioTrack();
    const canEncode = audioTrack
      ? await canEncodeAudio(audioCodec).catch(function cannot() {
          return false;
        })
      : false;
    let audioDropped = Boolean(audioTrack) && !canEncode;
    const isRetimed = request.speed !== 1;
    let stretched: AudioClip | null = null;
    if (audioTrack && canEncode && isRetimed) {
      const decoded = await decodeAudioRange(audioTrack, request.trim.start, request.trim.end);
      if (decoded) {
        stretched = {
          channels: timeStretch(decoded.channels, request.speed, decoded.sampleRate),
          sampleRate: decoded.sampleRate,
        };
      } else {
        audioDropped = true;
      }
    }
    const conversion = await Conversion.init({
      audio:
        audioTrack && canEncode && !isRetimed
          ? {
              codec: audioCodec,
              quality: new Quality({ bitrate: audioBitrate }),
              numberOfChannels: 2,
              ...(isMp4 ? {} : { sampleRate: 48_000 }),
            }
          : { discard: true },
      composable: true,
      input,
      output,
      showWarnings: false,
      tracks: "primary",
      trim: request.trim,
      video: {
        allowTransformationMetadata: false,
        quality:
          request.videoBitrate === null
            ? new Quality(qualityLevels[request.quality])
            : new Quality({ bitrate: request.videoBitrate }),
        codec: request.videoCodec,
        fit: "fill",
        flip: request.flip,
        forceTranscode: true,
        height: request.height,
        rotate: request.rotation,
        width: request.width,
        ...(request.crop ? { crop: request.crop } : {}),
        ...(isRetimed ? { process: createRetimer(request) } : {}),
      },
    });
    if (!conversion.isValid) throw new Error("This video cannot be converted");
    if (wasCanceled()) throw new ConversionCanceledError();
    activeConversion = conversion;
    let lastProgressTime = 0;
    conversion.onProgress = function reportProgress(progress) {
      const now = performance.now();
      if (now - lastProgressTime < 100) return;
      lastProgressTime = now;
      reply({ kind: "progress", progress });
    };
    const audioSource = stretched
      ? new AudioSampleSource({
          codec: audioCodec,
          quality: new Quality({ bitrate: audioBitrate }),
          transform: isMp4 || stretched.sampleRate === 48_000 ? {} : { sampleRate: 48_000 },
        })
      : null;
    if (audioSource) output.addAudioTrack(audioSource);
    await output.start();
    await Promise.all([
      conversion.execute(),
      stretched && audioSource
        ? consumeResult(addClipSamples(audioSource, stretched, AudioSample), function closeAudio() {
            audioSource.close();
          })
        : Promise.resolve(),
    ]);
    await output.finalize();
    reply({
      audioDropped,
      blob: new Blob([target.buffer ?? new ArrayBuffer(0)], {
        type: isMp4 ? "video/mp4" : "video/webm",
      }),
      kind: "done",
    });
  } catch (error) {
    await output.cancel().catch(function ignoreCancelError() {});
    reply(
      error instanceof ConversionCanceledError || wasCanceled()
        ? { kind: "canceled" }
        : { kind: "error" },
    );
  } finally {
    activeConversion = null;
    input.dispose();
  }
}

self.addEventListener("message", function handleCommand<
  EventType extends MessageEvent<ConvertCommand>,
>(event: Readonly<EventType>) {
  if (event.data.kind === "cancel") {
    isCanceled = true;
    void activeConversion?.cancel();
    return;
  }
  void convert(event.data);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
