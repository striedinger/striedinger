"use client";
import type * as React from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { StudioLayout } from "./studio-layout";
import type { Annotation, AnnotationTool, StudioScene } from "./studio-scene";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { renderStudio } from "./render-studio";

interface StudioCanvasProps {
  readonly annotationColor: string;
  readonly annotationText: string;
  readonly label: string;
  readonly layout: StudioLayout;
  readonly onAnnotate: (annotation: Annotation) => void;
  readonly scene: StudioScene;
  readonly screenshot: ImageBitmap;
  readonly tool: AnnotationTool | "none";
}

const maxPreviewWidth = 1600;
const minimumDrag = 0.01;

export function StudioCanvas({
  annotationColor,
  annotationText,
  label,
  layout,
  onAnnotate,
  scene,
  screenshot,
  tool,
}: StudioCanvasProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<Annotation | null>(null);

  useEffect(
    function drawPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const scale = Math.min(1, maxPreviewWidth / layout.width);
      const rendered = renderStudio(
        screenshot,
        layout,
        draft ? { ...scene, annotations: [...scene.annotations, draft] } : scene,
        scale,
      );
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      const context = canvas.getContext("2d");
      context?.clearRect(0, 0, canvas.width, canvas.height);
      context?.drawImage(rendered, 0, 0);
    },
    [draft, layout, scene, screenshot],
  );

  function toScreenFraction<EventType extends ReactPointerEvent<HTMLCanvasElement>>(
    event: Readonly<EventType>,
  ) {
    const rect = event.currentTarget.getBoundingClientRect();
    const sceneX = ((event.clientX - rect.left) / rect.width) * layout.width;
    const sceneY = ((event.clientY - rect.top) / rect.height) * layout.height;
    const { screen } = layout.frame;
    return {
      x: (sceneX - layout.frameX - screen.x) / screen.width,
      y: (sceneY - layout.frameY - screen.y) / screen.height,
    };
  }

  return (
    <ToolPreviewSurface className="p-2">
      <canvas
        ref={canvasRef}

        aria-label={label}
        className={cn(
          "block h-auto max-h-[70vh] max-w-full object-contain",
          tool !== "none" && "cursor-crosshair touch-none",
        )}
        onPointerDown={function startAnnotation<
          EventType extends React.PointerEvent<HTMLCanvasElement>,
        >(event: Readonly<EventType>) {
          if (tool === "none") return;
          const point = toScreenFraction(event);
          const id = crypto.randomUUID();
          if (tool === "text") {
            if (annotationText.trim() === "") return;
            onAnnotate({
              color: annotationColor,
              id,
              kind: "text",
              text: annotationText,
              x1: point.x,
              y1: point.y,
            });
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          setDraft({
            color: annotationColor,
            id,
            kind: tool,
            x1: point.x,
            x2: point.x,
            y1: point.y,
            y2: point.y,
          });
        }}
        onPointerMove={function extendAnnotation<
          EventType extends React.PointerEvent<HTMLCanvasElement>,
        >(event: Readonly<EventType>) {
          if (!draft || draft.kind === "text") return;
          const point = toScreenFraction(event);
          setDraft({ ...draft, x2: point.x, y2: point.y });
        }}
        onPointerUp={function finishAnnotation() {
          if (draft && draft.kind !== "text") {
            const isLongEnough = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > minimumDrag;
            if (isLongEnough) onAnnotate(draft);
          }
          setDraft(null);
        }}
        onPointerCancel={function cancelAnnotation() {
          setDraft(null);
        }}
      >
        {label}
      </canvas>
    </ToolPreviewSurface>
  );
}
