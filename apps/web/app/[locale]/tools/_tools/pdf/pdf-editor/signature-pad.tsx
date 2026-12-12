"use client";
import type * as React from "react";

import { useEffect, useRef } from "react";

import type { PagePoint } from "./editor-objects";

import { getStrokePath, smoothStroke } from "./editor-geometry";

interface SignaturePadProps {
  readonly color: string;
  readonly label: string;
  readonly lineWidth: number;
  readonly onChange: (strokes: readonly (readonly PagePoint[])[]) => void;
  readonly strokes: readonly (readonly PagePoint[])[];
}

const padWidth = 600;
const padHeight = 200;

export function SignaturePad({
  color,
  label,
  lineWidth,
  onChange,
  strokes,
}: SignaturePadProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<PagePoint[] | undefined>(undefined);

  function paint(activeStroke?: readonly PagePoint[]) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const scale = canvas.width / padWidth;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, padWidth, padHeight);
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const stroke of activeStroke ? [...strokes, activeStroke] : strokes) {
      context.stroke(new Path2D(getStrokePath(stroke)));
    }
  }

  useEffect(function paintStrokes() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const density = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = padWidth * density;
    canvas.height = padHeight * density;
    paint();
  });

  return (
    <div className="relative mx-4 overflow-hidden rounded-ios-lg bg-white shadow-ios-raised">
      <canvas
        ref={canvasRef}

        aria-label={label}
        className="block aspect-3/1 w-full cursor-crosshair touch-none"
        onPointerDown={function startStroke<
          EventType extends React.PointerEvent<HTMLCanvasElement>,
        >(event: Readonly<EventType>) {
          event.currentTarget.setPointerCapture(event.pointerId);
          activeStrokeRef.current = [toPadPoint(event.currentTarget, event.clientX, event.clientY)];
          paint(activeStrokeRef.current);
        }}
        onPointerMove={function extendStroke<
          EventType extends React.PointerEvent<HTMLCanvasElement>,
        >(event: Readonly<EventType>) {
          const stroke = activeStrokeRef.current;
          if (!stroke) return;
          stroke.push(toPadPoint(event.currentTarget, event.clientX, event.clientY));
          paint(smoothStroke(stroke));
        }}
        onPointerUp={function finishStroke() {
          const stroke = activeStrokeRef.current;
          activeStrokeRef.current = undefined;
          if (stroke)
            onChange([
              ...strokes.map(function mapCopyStroke(entryValue) {
                return copyStroke(entryValue);
              }),
              smoothStroke(stroke, 3),
            ]);
        }}
        onPointerCancel={function cancelStroke() {
          activeStrokeRef.current = undefined;
          paint();
        }}
      >
        {label}
      </canvas>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 bottom-10 h-px bg-black/20"
      />
    </div>
  );
}

function copyStroke(stroke: readonly PagePoint[]) {
  return [...stroke];
}

function toPadPoint<CanvasType extends HTMLCanvasElement>(
  canvas: Readonly<CanvasType>,
  clientX: number,
  clientY: number,
): PagePoint {
  const bounds = canvas.getBoundingClientRect();
  return [
    ((clientX - bounds.left) / bounds.width) * padWidth,
    ((clientY - bounds.top) / bounds.height) * padHeight,
  ];
}
