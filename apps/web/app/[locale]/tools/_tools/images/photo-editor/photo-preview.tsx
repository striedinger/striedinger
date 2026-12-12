"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Point, Rect } from "../editing-kit/geometry";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { Annotations, PhotoGeometry, PhotoLook, Stroke } from "./photo-edit-state";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { consumeResult } from "../../../../../../lib/consume-result";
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
  readonly annotations: Annotations;
  readonly brush: Pick<Stroke, "color" | "width">;
  readonly cropAspect: number | null;
  readonly geometry: PhotoGeometry;
  readonly look: PhotoLook;
  readonly markupTool: MarkupTool;
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
  readonly onAddStroke: (stroke: Stroke) => void;
  readonly onCropChange: (crop: Rect) => void;
  readonly onMoveText: (id: string, center: Point) => void;
  readonly onSelectText: (id: string | null) => void;
  readonly selectedTextId: string | null;
  readonly source: SourceImage;
  readonly tab: PhotoEditorTab;
}

export function PhotoPreview<Props extends PhotoPreviewProps>({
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
}: Readonly<Props>): React.JSX.Element {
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
    function renderPhoto(): (() => void) | undefined {
      const canvas = photoCanvasRef.current;
      if (!canvas) return undefined;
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
        return undefined;
      }
      const controller = new AbortController();
      void consumeResult(
        pixelStepsClient.process(pixels, { steps, scale: source.previewScale }, controller.signal),
        function paintPhoto<ImageType extends ImageData>(image: Readonly<ImageType>) {
          if (!controller.signal.aborted) paintImageData(canvas, image);
        },
      ).catch(function keepPreviousPreview() {});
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

            aria-label={messages["Edited photo preview"]}
            width={outputSize.width}
            height={outputSize.height}
            className="block h-auto max-h-[70vh] w-auto max-w-full"
          >
            {messages["Edited photo preview"]}
          </canvas>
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
                ? function startStroke<EventType extends React.PointerEvent<HTMLCanvasElement>>(
                    event: Readonly<EventType>,
                  ) {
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
