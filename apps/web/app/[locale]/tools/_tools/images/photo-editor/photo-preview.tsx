"use client";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Point, Rect } from "../editing-kit/geometry";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { Annotations, PhotoGeometry, PhotoLook, Stroke } from "./photo-edit-state";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { getContext2d, paintImageData } from "../editing-kit/canvas";
import { clamp, toLocalPoint } from "../editing-kit/geometry";
import { pixelStepsClient } from "../editing-kit/pixel-steps-client";
import { startPointerDrag } from "../editing-kit/pointer-drag";
import { ResizableRect } from "../editing-kit/resizable-rect";
import { ResizableRectKeyboardHint } from "../editing-kit/resizable-rect-keyboard-hint";
import { TextLayerOverlay } from "../editing-kit/text-layer-overlay";
import { buildLookSteps, getCropRect, getFrameSize } from "./photo-edit-state";
import { drawAnnotations, drawStroke, renderGeometry } from "./render-photo";

export type PhotoEditorTab = "crop" | "adjust" | "filters" | "markup";

export type MarkupTool = "draw" | "text";

interface PhotoPreviewProps {
  annotations: Annotations;
  brush: Pick<Stroke, "color" | "width">;
  cropAspect: number | null;
  geometry: PhotoGeometry;
  look: PhotoLook;
  markupTool: MarkupTool;
  messages: ToolMessages<PhotoEditorMessageKey>;
  onAddStroke: (stroke: Stroke) => void;
  onCropChange: (crop: Rect) => void;
  onMoveText: (id: string, center: Point) => void;
  onSelectText: (id: string | null) => void;
  selectedTextId: string | null;
  source: SourceImage;
  tab: PhotoEditorTab;
}

/**
 * The live photo: a downscaled render with the look applied in a worker, a markup layer drawn
 * over it, and the crop frame while cropping.
 */
export function PhotoPreview({
  annotations,
  brush,
  cropAspect,
  geometry,
  look,
  markupTool,
  messages,
  onAddStroke,
  onCropChange,
  onMoveText,
  onSelectText,
  selectedTextId,
  source,
  tab,
}: PhotoPreviewProps) {
  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const markupCanvasRef = useRef<HTMLCanvasElement>(null);
  const [draftStroke, setDraftStroke] = useState<Stroke | null>(null);
  const isCropping = tab === "crop";
  const displayGeometry = isCropping ? { ...geometry, crop: null } : geometry;
  const settledGeometry = useDebouncedValue(geometry, 40);
  const settledLook = useDebouncedValue(look, 40);
  const frame = getFrameSize(source.bitmap, geometry);
  const cropRect = getCropRect(source.bitmap, displayGeometry);
  const outputSize = {
    width: Math.max(1, Math.round(cropRect.width * source.previewScale)),
    height: Math.max(1, Math.round(cropRect.height * source.previewScale)),
  };

  useEffect(
    function renderPhoto() {
      const canvas = photoCanvasRef.current;
      if (!canvas) return;
      const base = renderGeometry(
        source.preview,
        source.bitmap,
        isCropping ? { ...settledGeometry, crop: null } : settledGeometry,
        source.previewScale,
      );
      const steps = buildLookSteps(settledLook);
      const pixels = getContext2d(base).getImageData(0, 0, base.width, base.height);
      if (steps.length === 0) {
        paintImageData(canvas, pixels);
        return;
      }
      const controller = new AbortController();
      void pixelStepsClient
        .process(pixels, { steps, scale: source.previewScale }, controller.signal)
        .then(function paintPhoto(image) {
          if (!controller.signal.aborted) paintImageData(canvas, image);
          return undefined;
        })
        .catch(function keepPreviousPreview() {
          return undefined;
        });
      return function cancelRender() {
        controller.abort();
      };
    },
    [isCropping, settledGeometry, settledLook, source],
  );

  useEffect(
    function renderMarkup() {
      const canvas = markupCanvasRef.current;
      if (!canvas) return;
      canvas.width = outputSize.width;
      canvas.height = outputSize.height;
      const context = getContext2d(canvas);
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawAnnotations(context, annotations, canvas);
      if (draftStroke) drawStroke(context, draftStroke, canvas);
    },
    [annotations, draftStroke, outputSize.width, outputSize.height],
  );

  const isDrawing = tab === "markup" && markupTool === "draw";

  return (
    <>
      <ToolPreviewSurface className="peer min-h-64">
        <div className="relative max-w-full">
          <canvas
            ref={photoCanvasRef}
            role="img"
            aria-label={messages["Edited photo preview"]}
            width={outputSize.width}
            height={outputSize.height}
            className="block h-auto max-h-[70vh] w-auto max-w-full"
          />
          <canvas
            ref={markupCanvasRef}
            aria-hidden="true"
            className={cn(
              "absolute inset-0 size-full",
              isCropping && "hidden",
              isDrawing ? "cursor-crosshair touch-none" : "pointer-events-none",
            )}
            onPointerDown={
              isDrawing
                ? function startStroke(event) {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    function toPoint(client: Point) {
                      const local = toLocalPoint(client, bounds, { width: 1, height: 1 });
                      return { x: clamp(local.x, 0, 1), y: clamp(local.y, 0, 1) };
                    }
                    const points = [toPoint({ x: event.clientX, y: event.clientY })];
                    const stroke: Stroke = { ...brush, id: crypto.randomUUID(), points };
                    setDraftStroke(stroke);
                    startPointerDrag(event, {
                      onMove(_delta, client) {
                        points.push(toPoint(client));
                        setDraftStroke({ ...stroke, points: [...points] });
                      },
                      onEnd() {
                        setDraftStroke(null);
                        onAddStroke({ ...stroke, points: [...points] });
                      },
                    });
                  }
                : undefined
            }
          />
          {tab === "markup" && markupTool === "text" ? (
            <TextLayerOverlay
              canvasSize={outputSize}
              layerLabel={messages["Text Layer"]}
              layers={annotations.texts}
              selectedId={selectedTextId}
              onMove={onMoveText}
              onSelect={onSelectText}
            />
          ) : null}
          {isCropping ? (
            <div className="absolute inset-0 overflow-hidden">
              <ResizableRect
                variant="crop"
                isSelected
                label={messages["Crop Area"]}
                aspect={cropAspect}
                bounds={frame}
                rect={geometry.crop ?? { x: 0, y: 0, width: frame.width, height: frame.height }}
                onChange={onCropChange}
              />
            </div>
          ) : null}
        </div>
      </ToolPreviewSurface>
      {isCropping ? <ResizableRectKeyboardHint messages={messages} /> : null}
    </>
  );
}
