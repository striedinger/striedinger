import type { BaseTrackMetadata, MetadataTags, Target, VideoSample } from "mediabunny";

import {
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  TextSubtitleSource,
} from "mediabunny";

import type { ExportCommand, ExportReply, ExportRequest } from "./export-messages";

import { consumeResult } from "../../../lib/consume-result";
import { hasText } from "../../../lib/values";
import { toIso6392, toLanguageTag } from "./caption-language";
import { captionsToWebVtt, findCaptionAt } from "./captions";
import { drawCaption } from "./draw-caption";
import { createWatermarkPainter } from "./draw-watermark";
import { isLocationTag, videoInputFormats } from "./video-input";

let activeConversion: Conversion | null = null;

const progressIntervalMilliseconds = 100;
const exportFilePrefix = "export-";

function reply(message: ExportReply) {
  self.postMessage(message, []);
}

interface ExportTarget {
  readonly discard: () => void;
  readonly finish: () => Promise<File>;
  readonly target: Target;
}

async function createTarget(outputName: string): Promise<ExportTarget> {
  try {
    const directory = await navigator.storage.getDirectory();
    await removeEarlierExports(directory).catch(function keepEarlierExports() {});
    const handle = await directory.getFileHandle(`${exportFilePrefix}${outputName}`, {
      create: true,
    });
    if (!supportsSyncAccess(handle)) throw new Error("Synchronous storage unavailable");
    const access = await handle.createSyncAccessHandle();
    access.truncate(0);
    const writable = new WritableStream<{
      readonly data: Readonly<Uint8Array>;
      readonly position: number;
    }>({
      write(chunk) {
        access.write(chunk.data, { at: chunk.position });
      },
    });
    return {
      discard() {
        access.close();
      },
      async finish() {
        access.flush();
        access.close();
        const file = await handle.getFile();
        return new File([file], outputName, { type: "video/mp4" });
      },
      target: new StreamTarget(writable),
    };
  } catch {
    const target = new BufferTarget();
    return {
      discard() {},
      finish() {
        return Promise.resolve(
          new File([target.buffer ?? new ArrayBuffer(0)], outputName, { type: "video/mp4" }),
        );
      },
      target,
    };
  }
}

async function removeEarlierExports(directory: FileSystemDirectoryHandle) {
  const names: string[] = [];
  for await (const name of directory.keys()) {
    if (name.startsWith(exportFilePrefix)) names.push(name);
  }
  await Promise.allSettled(
    names.map(function removeExport(name) {
      return directory.removeEntry(name);
    }),
  );
}

function describeSubtitleTrack(language: string | null) {
  const metadata: BaseTrackMetadata = {};
  if (!hasText(language)) return metadata;
  const languageCode = toIso6392(language);
  if (hasText(languageCode)) metadata.languageCode = languageCode;
  try {
    const tag = toLanguageTag(language);
    const name = new Intl.DisplayNames([tag], { type: "language" }).of(tag);
    if (hasText(name)) metadata.name = name;
  } catch {}
  return metadata;
}

async function createTags<InputType extends Input>(
  request: ExportRequest,
  input: Readonly<InputType>,
): Promise<MetadataTags> {
  const inputTags = await input.getMetadataTags();
  const raw = request.details.removeLocation
    ? Object.fromEntries(
        Object.entries(inputTags.raw ?? {}).filter(function keepTag([key]: readonly [
          string,
          unknown,
        ]) {
          return !isLocationTag(key);
        }),
      )
    : { ...inputTags.raw };

  const tags: MetadataTags = { ...inputTags, raw };
  if (request.cover) {
    tags.images = [
      {
        data: new Uint8Array(await request.cover.arrayBuffer()),
        kind: "coverFront",
        mimeType: "image/jpeg",
      },
    ];
  }
  const description = request.details.description.trim();
  const title = request.details.title.trim();
  if (description) tags.description = description;
  else delete tags.description;
  if (title) tags.title = title;
  else delete tags.title;
  return tags;
}

function createFrameOverlay(
  request: ExportRequest,
  burnsCaptions: boolean,
  logo: ImageBitmap | null,
) {
  let canvas: OffscreenCanvas | null = null;
  let timeOffset: number | null = null;
  const paintWatermark = request.watermark
    ? createWatermarkPainter({ ...request.watermark, logo })
    : null;
  return function drawOverlay<SampleType extends VideoSample>(sample: Readonly<SampleType>) {
    timeOffset ??= sample.timestamp < request.trim.start - 0.25 ? request.trim.start : 0;
    const sourceTime = sample.timestamp + timeOffset;
    const captionText = burnsCaptions
      ? (findCaptionAt(request.captions, sourceTime)?.text.trim() ?? "")
      : "";
    if (!captionText && !paintWatermark) return sample;
    const width = sample.displayWidth;
    const height = sample.displayHeight;
    if (!canvas || canvas.width !== width || canvas.height !== height) {
      canvas = new OffscreenCanvas(width, height);
    }
    const context = canvas.getContext("2d");
    if (!context) return sample;
    sample.draw(context, 0, 0, width, height);
    if (captionText) drawCaption(context, captionText, width, height);
    paintWatermark?.(context, sourceTime - request.trim.start, width, height);
    return canvas;
  };
}

async function exportVideo(request: ExportRequest) {
  const input = new Input({ formats: videoInputFormats, source: new BlobSource(request.file) });
  const { discard, finish, target } = await createTarget(request.outputName);
  const output = new Output({ format: new Mp4OutputFormat(), target });
  let watermarkLogo: ImageBitmap | null = null;
  try {
    const hasCaptions = request.captions.some(function hasCaptionText(caption) {
      return caption.text.trim() !== "";
    });
    const burnsCaptions = hasCaptions && request.captionMode === "burned";
    const addsSubtitleTrack = hasCaptions && request.captionMode === "track";
    const subtitles = addsSubtitleTrack ? new TextSubtitleSource("webvtt") : null;
    if (subtitles)
      output.addSubtitleTrack(subtitles, describeSubtitleTrack(request.captionLanguage));

    watermarkLogo = request.watermark?.logo
      ? await createImageBitmap(request.watermark.logo)
      : null;
    const drawsOverlay = burnsCaptions || request.watermark !== null;
    const highQuality = new Quality("high");
    const { resize } = request;
    const resizeOptions = resize
      ? {
          allowTransformationMetadata: false,
          fit: "fill" as const,
          height: resize.height,
          quality: new Quality({ bitrate: resize.bitrate }),
          width: resize.width,
        }
      : { quality: highQuality };
    const conversion = await Conversion.init({
      audio: { quality: highQuality },
      composable: true,
      input,
      output,
      showWarnings: false,
      trim: request.trim,
      video: drawsOverlay
        ? {
            allowTransformationMetadata: false,
            process: createFrameOverlay(request, burnsCaptions, watermarkLogo),
            ...resizeOptions,
          }
        : { forceTranscode: request.exactCuts, ...resizeOptions },
    });
    if (!conversion.isValid) throw new Error("This video cannot be converted");
    activeConversion = conversion;
    let lastProgressTime = 0;
    conversion.onProgress = function reportProgress(progress) {
      const now = performance.now();
      if (now - lastProgressTime < progressIntervalMilliseconds) return;
      lastProgressTime = now;
      reply({ kind: "progress", progress });
    };
    output.setMetadataTags(await createTags(request, input));
    await output.start();
    await Promise.all([
      conversion.execute(),
      subtitles
        ? consumeResult(
            subtitles.add(captionsToWebVtt(request.captions, request.trim)),
            function closeTrack() {
              subtitles.close();
            },
          )
        : Promise.resolve(),
    ]);
    await output.finalize();
    reply({ file: await finish(), kind: "done" });
  } catch (error) {
    try {
      await output.cancel();
    } catch {}
    discard();
    reply(error instanceof ConversionCanceledError ? { kind: "canceled" } : { kind: "error" });
  } finally {
    activeConversion = null;
    watermarkLogo?.close();
    input.dispose();
  }
}

self.addEventListener("message", function handleCommand<
  EventType extends MessageEvent<ExportCommand>,
>(event: Readonly<EventType>) {
  if (event.data.kind === "cancel") {
    void activeConversion?.cancel();
    return;
  }
  void exportVideo(event.data);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;

interface SyncFileHandle extends FileSystemFileHandle {
  createSyncAccessHandle(): Promise<{
    close(): void;
    flush(): void;
    truncate(size: number): void;
    write(bytes: Readonly<Uint8Array>, options: { readonly at: number }): number;
  }>;
}
function supportsSyncAccess(handle: FileSystemFileHandle): handle is SyncFileHandle {
  return "createSyncAccessHandle" in handle && typeof handle.createSyncAccessHandle === "function";
}
