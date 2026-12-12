import { env, pipeline, Tensor } from "@huggingface/transformers";
import { AudioSampleSink, BlobSource, Input } from "mediabunny";

import type {
  TranscriptionCommand,
  TranscriptionReply,
  TranscriptionRequest,
} from "./transcription-messages";
import type { VideoCaption } from "./types";

import { hasText } from "../../../lib/values";
import { splitLongCaption } from "./captions";
import { maximumTranscriptionSeconds } from "./transcription-messages";
import { videoInputFormats } from "./video-input";

const whisperSampleRate = 16_000;
const modelId = "onnx-community/whisper-tiny";

interface WhisperChunk {
  readonly text: string;
  readonly timestamp: readonly [number, number | null];
}

interface Transcriber {
  (
    audio: Readonly<Float32Array>,
    options: Readonly<Record<string, unknown>>,
  ): Promise<{ readonly chunks?: readonly WhisperChunk[]; readonly text: string }>;
  readonly model: {
    <InputsType extends Record<string, Tensor>>(
      inputs: Readonly<InputsType>,
    ): Promise<{ readonly logits: Tensor }>;
    readonly generation_config: {
      readonly decoder_start_token_id: number;
      readonly lang_to_id: Record<string, number>;
    };
  };
  readonly processor: (
    audio: Readonly<Float32Array>,
  ) => Promise<{ readonly input_features: Tensor }>;
}

let transcriberPromise: Promise<Transcriber> | null = null;
let downloadingJobId = "";
let jobQueue: Promise<unknown> = Promise.resolve();
const pendingJobs = new Set<string>();
const canceledJobs = new Set<string>();

class JobCanceled extends Error {}

function reply<MessageType extends TranscriptionReply>(message: Readonly<MessageType>) {
  self.postMessage(message, []);
}

async function hasWebGpu() {
  const gpu = (navigator as { readonly gpu?: { readonly requestAdapter: () => Promise<unknown> } })
    .gpu;
  return Boolean(gpu && (await gpu.requestAdapter().catch(() => null)));
}

function loadTranscriber() {
  transcriberPromise ??= createTranscriber().catch(function forgetFailedLoad(error: unknown) {
    transcriberPromise = null;
    throw error;
  });
  return transcriberPromise;
}

async function createTranscriber() {
  const useWebGpu = await hasWebGpu();
  const runtimeVersion = env.backends.onnx.versions?.web;
  const runtimeBuild = useWebGpu ? "ort-wasm-simd-threaded.asyncify" : "ort-wasm-simd-threaded";
  const runtimeBase = new URL(`/vendor/onnxruntime-web/${runtimeVersion}/`, location.origin);
  env.allowLocalModels = false;
  if (env.backends.onnx.wasm) {
    env.backends.onnx.wasm.wasmPaths = {
      mjs: new URL(`${runtimeBuild}.mjs`, runtimeBase).href,
      wasm: new URL(`${runtimeBuild}.wasm`, runtimeBase).href,
    };
  }
  const downloads = new Map<string, { readonly loaded: number; readonly total: number }>();
  const transcriber = await pipeline("automatic-speech-recognition", modelId, {
    device: useWebGpu ? { decoder_model_merged: "wasm", encoder_model: "webgpu" } : "wasm",
    dtype: useWebGpu
      ? { decoder_model_merged: "q8", encoder_model: "q4" }
      : { decoder_model_merged: "q8", encoder_model: "q8" },
    progress_callback(event: {
      readonly file?: string;
      readonly loaded?: number;
      readonly status: string;
      readonly total?: number;
    }) {
      if (
        event.status !== "progress" ||
        !hasText(event.file) ||
        event.total === undefined ||
        event.total === 0
      )
        return;
      downloads.set(event.file, { loaded: event.loaded ?? 0, total: event.total });
      let loaded = 0;
      let total = 0;
      for (const download of downloads.values()) {
        loaded += download.loaded;
        total += download.total;
      }
      reply({ id: downloadingJobId, kind: "download", progress: total > 0 ? loaded / total : 0 });
    },
  });
  if (!isTranscriber(transcriber)) throw new Error("Incompatible speech model");
  return transcriber;
}

async function readAudio(file: File, start: number, end: number) {
  const input = new Input({ formats: videoInputFormats, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return null;
    const length = Math.ceil((end - start) * whisperSampleRate);
    const sums = new Float32Array(length);
    const counts = new Uint16Array(length);
    let channel = new Float32Array(0);
    for await (const sample of new AudioSampleSink(track).samples(start, end)) {
      const frames = sample.numberOfFrames;
      if (channel.length < frames) channel = new Float32Array(frames);
      const ratio = whisperSampleRate / sample.sampleRate;
      const offset = (sample.timestamp - start) * whisperSampleRate;
      for (let channelIndex = 0; channelIndex < sample.numberOfChannels; channelIndex += 1) {
        sample.copyTo(channel, {
          format: "f32-planar",
          frameCount: frames,
          planeIndex: channelIndex,
        });
        for (let frame = 0; frame < frames; frame += 1) {
          const target = Math.floor(offset + frame * ratio);
          if (target < 0 || target >= length) continue;
          sums[target] = (sums[target] ?? 0) + (channel[frame] ?? 0);
          counts[target] = (counts[target] ?? 0) + 1;
        }
      }
      sample.close();
    }
    for (let index = 0; index < length; index += 1) {
      const count = counts[index] ?? 0;
      if (count > 0) sums[index] = (sums[index] ?? 0) / count;
    }
    return sums;
  } finally {
    input.dispose();
  }
}

function findLoudestWindow(audio: Readonly<Float32Array>) {
  const windowLength = 30 * whisperSampleRate;
  if (audio.length <= windowLength) return audio;
  const blockLength = whisperSampleRate;
  const blockEnergies = new Float64Array(Math.ceil(audio.length / blockLength));
  for (let index = 0; index < audio.length; index += 1) {
    const value = audio[index] ?? 0;
    const block = Math.floor(index / blockLength);
    blockEnergies[block] = (blockEnergies[block] ?? 0) + value * value;
  }
  const windowBlocks = windowLength / blockLength;
  let windowEnergy = 0;
  for (let block = 0; block < windowBlocks; block += 1) windowEnergy += blockEnergies[block] ?? 0;
  let loudestEnergy = windowEnergy;
  let loudestStart = 0;
  for (let block = windowBlocks; block < blockEnergies.length; block += 1) {
    windowEnergy += (blockEnergies[block] ?? 0) - (blockEnergies[block - windowBlocks] ?? 0);
    if (windowEnergy > loudestEnergy) {
      loudestEnergy = windowEnergy;
      loudestStart = block - windowBlocks + 1;
    }
  }
  const start = Math.min(loudestStart * blockLength, audio.length - windowLength);
  return audio.subarray(start, start + windowLength);
}

async function detectLanguage<TranscriberType extends Transcriber>(
  transcriber: Readonly<TranscriberType>,
  audio: Readonly<Float32Array>,
) {
  const config = transcriber.model.generation_config;
  const { input_features } = await transcriber.processor(findLoudestWindow(audio));
  const { logits } = await transcriber.model({
    decoder_input_ids: new Tensor(
      "int64",
      BigInt64Array.of(BigInt(config.decoder_start_token_id)),
      [1, 1],
    ),
    input_features,
  });
  const scores = logits.data;
  if (!(scores instanceof Float32Array)) throw new TypeError("Invalid language scores");
  let language: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const [token, id] of Object.entries(config.lang_to_id)) {
    const score = scores[id] ?? Number.NEGATIVE_INFINITY;
    if (score > bestScore) {
      bestScore = score;
      language = token.slice(2, -2);
    }
  }
  return language;
}

async function transcribe({ end, file, id, start }: TranscriptionRequest) {
  function checkCanceled() {
    if (canceledJobs.has(id)) throw new JobCanceled();
  }
  if (end - start > maximumTranscriptionSeconds) {
    reply({ id, kind: "error", reason: "too-long" });
    return;
  }
  checkCanceled();
  downloadingJobId = id;
  const [transcriber, audio] = await Promise.all([loadTranscriber(), readAudio(file, start, end)]);
  checkCanceled();
  if (!audio) {
    reply({ id, kind: "error", reason: "no-audio" });
    return;
  }
  reply({ id, kind: "transcribing" });
  const language = await detectLanguage(transcriber, audio).catch(function assumeNothing() {
    return null;
  });
  checkCanceled();
  const result = await transcriber(audio, {
    chunk_length_s: 30,
    language,
    return_timestamps: true,
    stride_length_s: 5,
    task: "transcribe",
  });
  checkCanceled();
  const captions: VideoCaption[] = (result.chunks ?? []).flatMap(function toCaptions(chunk) {
    const text = chunk.text.trim();
    const [chunkStart, chunkEnd] = chunk.timestamp;
    if (!text) return [];
    return splitLongCaption({
      end: Math.min(end, start + (chunkEnd ?? end - start)),
      id: crypto.randomUUID(),
      start: start + chunkStart,
      text,
    });
  });
  reply({ captions, id, kind: "done", language });
}

self.addEventListener(
  "message",
  function handleCommand(event: { readonly data: TranscriptionCommand }) {
    const command = event.data;
    if (command.kind === "cancel") {
      if (pendingJobs.has(command.id)) canceledJobs.add(command.id);
      return;
    }
    pendingJobs.add(command.id);
    jobQueue = jobQueue.then(function runJob() {
      return transcribe(command)
        .catch(function reportFailure(error: unknown) {
          if (!(error instanceof JobCanceled))
            reply({ id: command.id, kind: "error", reason: "failed" });
        })
        .finally(function forgetJob() {
          pendingJobs.delete(command.id);
          canceledJobs.delete(command.id);
        });
    });
  },
);

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;

function isTranscriber(value: unknown): value is Transcriber {
  if (
    typeof value !== "function" ||
    !("processor" in value) ||
    typeof value.processor !== "function" ||
    !("model" in value) ||
    typeof value.model !== "function" ||
    !("generation_config" in value.model)
  )
    return false;
  const config = value.model.generation_config;
  return (
    typeof config === "object" &&
    config !== null &&
    "decoder_start_token_id" in config &&
    typeof config.decoder_start_token_id === "number" &&
    "lang_to_id" in config &&
    typeof config.lang_to_id === "object" &&
    config.lang_to_id !== null &&
    Object.values(config.lang_to_id).every(function isToken(token: unknown) {
      return typeof token === "number";
    })
  );
}
