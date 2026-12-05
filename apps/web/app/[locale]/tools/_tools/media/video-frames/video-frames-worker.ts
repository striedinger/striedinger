/// <reference lib="webworker" />

import type { InputVideoTrack } from "mediabunny";

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";

import { layoutFrameGrid } from "./frame-grid-layout";
import { formatFrameTime } from "./frame-timestamps";

export type FrameImageType = "image/png" | "image/jpeg" | "image/webp";

interface ImageSettings {
  quality: number;
  type: FrameImageType;
}

export type FramesRequest =
  | (ImageSettings & { file: File; id: number; kind: "frames"; timestamps: number[] })
  | (ImageSettings & {
      columns: number;
      file: File;
      /** Lines drawn above the grid, such as the file name and its details. */
      header: string[];
      id: number;
      kind: "grid";
      rows: number;
      showTimestamps: boolean;
      timestamps: number[];
      width: number;
    });

export type FramesReply =
  | { done: number; id: number; kind: "progress"; total: number }
  | { frames: { blob: Blob; time: number }[]; id: number; kind: "frames" }
  | { blob: Blob; id: number; kind: "grid" }
  | { id: number; kind: "error" };

function reply(message: FramesReply) {
  self.postMessage(message);
}

function encode(canvas: OffscreenCanvas, settings: ImageSettings) {
  return canvas.convertToBlob(
    settings.type === "image/png"
      ? { type: settings.type }
      : { quality: settings.quality, type: settings.type },
  );
}

function asOffscreen(canvas: HTMLCanvasElement | OffscreenCanvas) {
  if (canvas instanceof OffscreenCanvas) return canvas;
  throw new TypeError("Expected an OffscreenCanvas in a worker");
}

async function exportFrames(
  track: InputVideoTrack,
  request: Extract<FramesRequest, { kind: "frames" }>,
) {
  const sink = new CanvasSink(track, { alpha: false });
  const frames: { blob: Blob; time: number }[] = [];
  let index = 0;
  for await (const wrapped of sink.canvasesAtTimestamps(request.timestamps)) {
    const time = request.timestamps[index] ?? 0;
    index += 1;
    if (wrapped) frames.push({ blob: await encode(asOffscreen(wrapped.canvas), request), time });
    reply({ done: index, id: request.id, kind: "progress", total: request.timestamps.length });
  }
  reply({ frames, id: request.id, kind: "frames" });
}

async function exportGrid(
  track: InputVideoTrack,
  request: Extract<FramesRequest, { kind: "grid" }>,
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

self.addEventListener("message", function handleMessage(event: MessageEvent<FramesRequest>) {
  void handleRequest(event.data);
});
