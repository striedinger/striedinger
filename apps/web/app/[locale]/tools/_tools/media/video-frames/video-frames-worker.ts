import type { InputVideoTrack } from "mediabunny";

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";

import type { ReadonlyValue } from "../../../../../../lib/values";

import { layoutFrameGrid } from "./frame-grid-layout";
import { formatFrameTime } from "./frame-timestamps";

export type FrameImageType = "image/png" | "image/jpeg" | "image/webp";

interface ImageSettings {
  readonly quality: number;
  readonly type: FrameImageType;
}

export type FramesRequest =
  | (ImageSettings & {
      readonly file: File;
      readonly id: number;
      readonly kind: "frames";
      readonly timestamps: readonly number[];
    })
  | (ImageSettings & {
      readonly columns: number;
      readonly file: File;
      readonly header: readonly string[];
      readonly id: number;
      readonly kind: "grid";
      readonly rows: number;
      readonly showTimestamps: boolean;
      readonly timestamps: readonly number[];
      readonly width: number;
    });

export type FramesReply =
  | {
      readonly done: number;
      readonly id: number;
      readonly kind: "progress";
      readonly total: number;
    }
  | {
      readonly frames: readonly { readonly blob: Blob; readonly time: number }[];
      readonly id: number;
      readonly kind: "frames";
    }
  | { readonly blob: Blob; readonly id: number; readonly kind: "grid" }
  | { readonly id: number; readonly kind: "error" };

function reply(message: FramesReply) {
  self.postMessage(message, []);
}

function encode(canvas: Readonly<OffscreenCanvas>, settings: ImageSettings) {
  return canvas.convertToBlob(
    settings.type === "image/png"
      ? { type: settings.type }
      : { quality: settings.quality, type: settings.type },
  );
}

function asOffscreen<CanvasType extends HTMLCanvasElement | OffscreenCanvas>(
  canvas: ReadonlyValue<CanvasType>,
) {
  if (canvas instanceof OffscreenCanvas) return canvas;
  throw new TypeError("Expected an OffscreenCanvas in a worker");
}

async function exportFrames<TrackType extends InputVideoTrack>(
  track: Readonly<TrackType>,
  request: Extract<FramesRequest, { readonly kind: "frames" }>,
) {
  const sink = new CanvasSink(track, { alpha: false });
  const frames: { readonly blob: Blob; readonly time: number }[] = [];
  let index = 0;
  for await (const wrapped of sink.canvasesAtTimestamps(request.timestamps)) {
    const time = request.timestamps[index] ?? 0;
    index += 1;
    if (wrapped) frames.push({ blob: await encode(asOffscreen(wrapped.canvas), request), time });
    reply({ done: index, id: request.id, kind: "progress", total: request.timestamps.length });
  }
  reply({ frames, id: request.id, kind: "frames" });
}

async function exportGrid<TrackType extends InputVideoTrack>(
  track: Readonly<TrackType>,
  request: Extract<FramesRequest, { readonly kind: "grid" }>,
) {
  const [frameWidth, frameHeight] = await Promise.all([
    track.getDisplayWidth(),
    track.getDisplayHeight(),
  ]);
  const fontSize = Math.max(14, Math.round(request.width / 70));
  const headerHeight =
    request.header.length > 0 ? Math.round(fontSize * 1.5 * request.header.length + fontSize) : 0;
  const layout = layoutFrameGrid({
    columns: request.columns,
    frameHeight,
    frameWidth,
    headerHeight,
    rows: request.rows,
    width: request.width,
  });
  const canvas = new OffscreenCanvas(layout.width, layout.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The canvas is unavailable");
  context.fillStyle = "#111";
  context.fillRect(0, 0, layout.width, layout.height);
  context.fillStyle = "#fff";
  context.textBaseline = "top";
  for (const [lineIndex, line] of request.header.entries()) {
    context.font = `${lineIndex === 0 ? 600 : 400} ${fontSize}px system-ui, sans-serif`;
    context.fillText(
      line,
      layout.gap * 2,
      Math.round(fontSize * 0.6 + lineIndex * fontSize * 1.5),
      layout.width - layout.gap * 4,
    );
  }
  const sink = new CanvasSink(track, {
    alpha: false,
    fit: "cover",
    height: layout.cells[0]?.height ?? frameHeight,
    width: layout.cells[0]?.width ?? frameWidth,
  });
  let index = 0;
  const labelSize = Math.max(11, Math.round((layout.cells[0]?.width ?? 200) / 14));
  for await (const wrapped of sink.canvasesAtTimestamps(request.timestamps)) {
    const cell = layout.cells[index];
    const time = request.timestamps[index] ?? 0;
    index += 1;
    if (!cell) continue;
    if (wrapped) context.drawImage(wrapped.canvas, cell.x, cell.y, cell.width, cell.height);
    if (request.showTimestamps) {
      const label = formatFrameTime(time);
      context.font = `600 ${labelSize}px ui-monospace, monospace`;
      const textWidth = context.measureText(label).width;
      const padding = Math.round(labelSize * 0.35);
      context.fillStyle = "rgb(0 0 0 / 0.6)";
      context.fillRect(
        cell.x + cell.width - textWidth - padding * 3,
        cell.y + cell.height - labelSize - padding * 3,
        textWidth + padding * 2,
        labelSize + padding * 2,
      );
      context.fillStyle = "#fff";
      context.fillText(
        label,
        cell.x + cell.width - textWidth - padding * 2,
        cell.y + cell.height - labelSize - padding * 2,
      );
    }
    reply({ done: index, id: request.id, kind: "progress", total: request.timestamps.length });
  }
  reply({ blob: await encode(canvas, request), id: request.id, kind: "grid" });
}

async function handleRequest(request: FramesRequest) {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(request.file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error("The file has no video track");
    await (request.kind === "frames" ? exportFrames(track, request) : exportGrid(track, request));
  } catch {
    reply({ id: request.id, kind: "error" });
  } finally {
    input.dispose();
  }
}

self.addEventListener("message", function handleMessage(event: { readonly data: FramesRequest }) {
  void handleRequest(event.data);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
