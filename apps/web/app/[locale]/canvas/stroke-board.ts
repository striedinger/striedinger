import { PEN_BY_ID, dotRadius, polylinePath, strokePath } from "drawesome";

import {
  type CanvasOperation,
  type PointList,
  type SharedStroke,
  boardSize,
  copyPoints,
  decodePoints,
} from "./shared-stroke";

const pixelsPerUnit = 2;
export const canvasPixelSize = {
  height: boardSize.h * pixelsPerUnit,
  width: boardSize.w * pixelsPerUnit,
} as const;
const maximumStrokes = 3_000;

function compareStrokes(first: SharedStroke, second: SharedStroke) {
  return first.order - second.order || (first.id < second.id ? -1 : 1);
}

function createStrokePath(stroke: SharedStroke): Path2D {
  const points = decodePoints(stroke.points, stroke.pressures);
  if (stroke.tool === "eraser") return new Path2D(polylinePath(points));
  const outline = strokePath(stroke.tool, stroke.size, points, true, {
    simulatePressure: stroke.pressures === undefined,
  });
  const path = new Path2D(outline);
  const [firstPoint] = points;
  if (outline === "" && firstPoint) {
    path.arc(firstPoint[0], firstPoint[1], dotRadius(stroke.size), 0, Math.PI * 2);
  }
  return path;
}

export class StrokeBoard {
  #context: CanvasRenderingContext2D | null = null;
  #lastPainted: SharedStroke | undefined;
  #newestOrder = 0;
  readonly #paths = new Map<string, Path2D>();
  readonly #removedIds = new Set<string>();
  #repaintFrame = 0;
  readonly #strokes = new Map<string, SharedStroke>();

  attach<CanvasType extends HTMLCanvasElement>(canvas: Readonly<CanvasType>) {
    this.#context = canvas.getContext("2d");
    this.#context?.setTransform(pixelsPerUnit, 0, 0, pixelsPerUnit, 0, 0);
    this.#repaint();
  }

  detach() {
    cancelAnimationFrame(this.#repaintFrame);
    this.#repaintFrame = 0;
    this.#context = null;
  }

  apply(operations: readonly CanvasOperation[]) {
    const added: SharedStroke[] = [];
    let hasRemovedStroke = false;
    for (const operation of operations) {
      if (operation.type === "remove") {
        this.#removedIds.add(operation.id);
        this.#paths.delete(operation.id);
        hasRemovedStroke = this.#strokes.delete(operation.id) || hasRemovedStroke;
      } else if (this.#canAdd(operation.stroke)) {
        this.#strokes.set(operation.stroke.id, operation.stroke);
        this.#newestOrder = Math.max(this.#newestOrder, operation.stroke.order);
        added.push(operation.stroke);
      }
    }
    if (hasRemovedStroke) {
      this.scheduleRepaint();
      return;
    }
    this.#paintAdded(added);
  }

  nextOrder(now: number) {
    return Math.max(Math.round(now), this.#newestOrder + 1);
  }

  previewErasing(points: PointList, size: number) {
    this.#erase(new Path2D(polylinePath(copyPoints(points))), size);
  }

  scheduleRepaint() {
    if (this.#repaintFrame !== 0) return;
    const repaint = () => {
      this.#repaintFrame = 0;
      this.#repaint();
    };
    this.#repaintFrame = requestAnimationFrame(repaint);
  }

  #canAdd(stroke: SharedStroke) {
    return !this.#strokes.has(stroke.id) && !this.#removedIds.has(stroke.id);
  }

  #paintAdded<AddedType extends SharedStroke[]>(added: Readonly<AddedType>) {
    if (added.length === 0) return;
    const sorted = added.toSorted(compareStrokes);
    const [first] = sorted;
    if (
      this.#repaintFrame !== 0 ||
      sorted.some(function isEraserStroke(stroke) {
        return stroke.tool === "eraser";
      }) ||
      (first && this.#lastPainted && compareStrokes(first, this.#lastPainted) < 0)
    ) {
      this.scheduleRepaint();
      return;
    }
    for (const stroke of sorted) this.#paint(stroke);
  }

  #repaint() {
    this.#context?.clearRect(0, 0, boardSize.w, boardSize.h);
    this.#lastPainted = undefined;
    const sorted = Array.from(this.#strokes.values()).toSorted(compareStrokes);
    for (const stroke of sorted.splice(0, sorted.length - maximumStrokes)) {
      this.#strokes.delete(stroke.id);
      this.#paths.delete(stroke.id);
    }
    for (const stroke of sorted) this.#paint(stroke);
  }

  #paint(stroke: SharedStroke) {
    this.#lastPainted = stroke;
    const context = this.#context;
    if (!context) return;
    const path = this.#paths.get(stroke.id) ?? createStrokePath(stroke);
    this.#paths.set(stroke.id, path);
    if (stroke.tool === "eraser") {
      this.#erase(path, stroke.size);
      return;
    }
    context.globalAlpha = stroke.opacity;
    context.globalCompositeOperation =
      PEN_BY_ID[stroke.tool].blend === "multiply" ? "multiply" : "source-over";
    context.fillStyle = stroke.color;
    context.fill(path);
  }

  #erase(path: Path2D, size: number) {
    const context = this.#context;
    if (!context) return;
    context.globalAlpha = 1;
    context.globalCompositeOperation = "destination-out";
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = size;
    context.stroke(path);
  }
}
