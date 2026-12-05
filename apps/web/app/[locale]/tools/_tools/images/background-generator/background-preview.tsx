"use client";

import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

import type { BackgroundDesign } from "./background-design";

import { createDrawingCanvas } from "../generators-shared/drawing-canvas";
import { fitWithin } from "../generators-shared/fit-size";
import { renderBackground } from "./render-background";

interface BackgroundPreviewProps {
  children?: ReactNode;
  design: BackgroundDesign;
  height: number;
  label: string;
  width: number;
}

const previewSize = 960;

/** A scaled-down rendering of the export, with room for overlays such as mesh handles. */
export function BackgroundPreview({
  children,
  design,
  height,
  label,
  width,
}: BackgroundPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = fitWithin(width, height, previewSize, previewSize);
  const unit = size.width / width;

  useEffect(
    function drawPreview() {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;
      let isCurrent = true;
      const frame = createDrawingCanvas(size.width, size.height);
      void renderBackground(frame, design, unit)
        .then(function showFrame() {
          if (!isCurrent) return undefined;
          const context = canvas.getContext("2d");
          context?.clearRect(0, 0, canvas.width, canvas.height);
          context?.drawImage(frame, 0, 0);
          return undefined;
        })
        .catch(function ignoreFailedFrame() {});
      return function discardFrame() {
        isCurrent = false;
      };
    },
    [design, unit, size.width, size.height],
  );

  return (
    <div
      className="relative mx-auto w-full overflow-hidden rounded-ios-xl shadow-ios-raised"
      style={{ aspectRatio: `${width} / ${height}`, maxWidth: `calc(32rem * ${width / height})` }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        width={size.width}
        height={size.height}
        className="block size-full"
      />
      {children}
    </div>
  );
}
