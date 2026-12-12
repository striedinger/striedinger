"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Point, Rect } from "../editing-kit/geometry";
import type { ResizableRectMessageKey } from "../editing-kit/resizable-rect-messages";
import type { SourceImage } from "../editing-kit/use-source-image";
import type { RedactRegion, RedactShape } from "./redact-regions";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { clamp, rectFromPoints, toLocalPoint } from "../editing-kit/geometry";
import { startPointerDrag } from "../editing-kit/pointer-drag";
import { ResizableRect } from "../editing-kit/resizable-rect";
import { ResizableRectKeyboardHint } from "../editing-kit/resizable-rect-keyboard-hint";
import { isUsableShape } from "./redact-regions";
import { burnRedactions } from "./render-redactions";

export type RedactTool = "rect" | "brush";

interface RedactPreviewProps {
  readonly brushSize: number;
  readonly getRegionLabel: (index: number) => string;
  readonly label: string;
  readonly messages: ToolMessages<ResizableRectMessageKey>;
  readonly onChangeRegion: (id: string, shape: RedactShape) => void;
  readonly onCreateRegion: (shape: RedactShape) => void;
  readonly onDeleteRegion: (id: string) => void;
  readonly onSelectRegion: (id: string | null) => void;
  readonly regions: readonly RedactRegion[];
  readonly selectedId: string | null;
  readonly source: SourceImage;
  readonly tool: RedactTool;
}

function toPolylinePoints(points: readonly Point[]) {
  return points
    .map(function formatPoint(point) {
      return `${point.x},${point.y}`;
    })
    .join(" ");
}

export function RedactPreview<Props extends RedactPreviewProps>({
  brushSize,
  getRegionLabel,
  label,
  messages,
  onChangeRegion,
  onCreateRegion,
  onDeleteRegion,
  onSelectRegion,
  regions,
  selectedId,
  source,
  tool,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<RedactShape | null>(null);
  const settledRegions = useDebouncedValue(regions, 50);
  const image = source.bitmap;
  const hasBoxes = regions.some(function isBox(region) {
    return region.shape.kind === "rect";
  });

  useEffect(
    function renderRedactions() {
      let isCurrent = true;
      const working = createCanvas(source.preview.width, source.preview.height);
      getContext2d(working).drawImage(source.preview, 0, 0);
      void consumeResult(
        burnRedactions(working, settledRegions, source.bitmap, source.previewScale),
        function paintPreview() {
          const canvas = canvasRef.current;
          if (!isCurrent || !canvas) return;
          getContext2d(canvas).drawImage(working, 0, 0);
        },
      ).catch(function keepPreviousPreview() {});
      return function cancelRender() {
        isCurrent = false;
      };
    },
    [settledRegions, source],
  );

  return (
    <>
      <ToolPreviewSurface className="peer min-h-64">
        <div className="relative max-w-full">
          <canvas
            ref={canvasRef}

            aria-label={label}
            width={source.preview.width}
            height={source.preview.height}
            className="block h-auto max-h-[70vh] w-auto max-w-full"
          >
            {label}
          </canvas>
          <div
            className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={function startShape<
              EventType extends React.PointerEvent<HTMLDivElement>,
            >(event: Readonly<EventType>) {
              if (event.target !== event.currentTarget) return;
              onSelectRegion(null);
              const bounds = event.currentTarget.getBoundingClientRect();
              function toImagePoint(client: Point) {
                const local = toLocalPoint(client, bounds, image);
                return { x: clamp(local.x, 0, image.width), y: clamp(local.y, 0, image.height) };
              }
              const start = toImagePoint({ x: event.clientX, y: event.clientY });
              const points = [start];
              let shape: RedactShape =
                tool === "rect"
                  ? { kind: "rect", rect: { ...start, width: 0, height: 0 } }
                  : { kind: "brush", points, size: brushSize };
              setDraft(shape);
              startPointerDrag(event, {
                onMove(_delta, client) {
                  const point = toImagePoint(client);
                  if (tool === "rect") {
                    shape = { kind: "rect", rect: rectFromPoints(start, point) };
                  } else {
                    points.push(point);
                    shape = { kind: "brush", points: [...points], size: brushSize };
                  }
                  setDraft(shape);
                },
                onEnd() {
                  setDraft(null);
                  if (isUsableShape(shape, image)) onCreateRegion(shape);
                },
              });
            }}
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
              viewBox={`0 0 ${image.width} ${image.height}`}
              preserveAspectRatio="none"
            >
              {regions.map(function renderBrushOutline(region) {
                if (region.shape.kind !== "brush") return null;
                return (
                  <polyline
                    key={region.id}
                    points={toPolylinePoints(region.shape.points)}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={region.shape.size}
                    className={cn(
                      region.id === selectedId ? "stroke-ios-tint/35" : "stroke-white/15",
                    )}
                  />
                );
              })}
              {draft?.kind === "brush" ? (
                <polyline
                  points={toPolylinePoints(draft.points)}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={draft.size}
                  className="stroke-ios-tint/45"
                />
              ) : null}
              {draft?.kind === "rect" ? (
                <rect
                  {...draft.rect}
                  className="fill-ios-tint/20 stroke-ios-tint"
                  strokeWidth={Math.max(image.width, image.height) / 400}
                />
              ) : null}
            </svg>
            {regions.map(function renderRectRegion(region, index) {
              if (region.shape.kind !== "rect") return null;
              return (
                <ResizableRect
                  key={region.id}
                  variant="region"
                  label={getRegionLabel(index)}
                  aspect={null}
                  bounds={image}
                  rect={region.shape.rect}
                  isSelected={region.id === selectedId}
                  onSelect={function selectRegion() {
                    onSelectRegion(region.id);
                  }}
                  onChange={function changeRect(rect: Rect) {
                    onChangeRegion(region.id, { kind: "rect", rect });
                  }}
                  onDelete={function deleteRegion() {
                    onDeleteRegion(region.id);
                  }}
                />
              );
            })}
          </div>
        </div>
      </ToolPreviewSurface>
      {hasBoxes ? <ResizableRectKeyboardHint messages={messages} /> : null}
    </>
  );
}
