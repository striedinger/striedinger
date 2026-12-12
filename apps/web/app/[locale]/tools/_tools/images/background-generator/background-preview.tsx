"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

import type { BackgroundDesign } from "./background-design";

import { consumeResult } from "../../../../../../lib/consume-result";
import { createDrawingCanvas } from "../generators-shared/drawing-canvas";
import { fitWithin } from "../generators-shared/fit-size";
import { renderBackground } from "./render-background";

interface BackgroundPreviewProps {
  readonly children?: ReactNode;
  readonly design: BackgroundDesign;
  readonly height: number;
  readonly label: string;
  readonly width: number;
}

const previewSize = 960;

export function BackgroundPreview<Props extends BackgroundPreviewProps>({
  children,
  design,
  height,
  label,
  width,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = fitWithin(width, height, previewSize, previewSize);
  const unit = size.width / width;

  useEffect(
    function drawPreview(): (() => void) | undefined {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;
      let isCurrent = true;
      const frame = createDrawingCanvas(size.width, size.height);
      void consumeResult(renderBackground(frame, design, unit), function showFrame() {
        if (!isCurrent) return;
        const context = canvas.getContext("2d");
        context?.clearRect(0, 0, canvas.width, canvas.height);
        context?.drawImage(frame, 0, 0);
      }).catch(function ignoreFailedFrame() {});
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

        aria-label={label}
        width={size.width}
        height={size.height}
        className="block size-full"
      >
        {label}
      </canvas>
      {children}
    </div>
  );
}
