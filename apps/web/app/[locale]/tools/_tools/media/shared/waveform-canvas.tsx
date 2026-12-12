"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

import { computeWaveformPeaks } from "./waveform-peaks";

interface WaveformCanvasProps {
  readonly channels: readonly Float32Array[];
  readonly className?: string;
}

export function WaveformCanvas<Props extends WaveformCanvasProps>({
  channels,
  className,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawWaveform(): (() => void) | undefined {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;
      function draw() {
        if (!canvas) return;
        const ratio = window.devicePixelRatio || 1;
        const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
        const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) return;
        const { maximum, minimum } = computeWaveformPeaks(channels, width);
        context.clearRect(0, 0, width, height);
        context.fillStyle = getComputedStyle(canvas).color;
        const middle = height / 2;
        for (let column = 0; column < width; column += 1) {
          const top = middle - (maximum[column] ?? 0) * middle;
          const bottom = middle - (minimum[column] ?? 0) * middle;
          context.fillRect(column, top, 1, Math.max(ratio, bottom - top));
        }
      }
      draw();
      const observer = new ResizeObserver(draw);
      observer.observe(canvas);
      return function stopObserving() {
        observer.disconnect();
      };
    },
    [channels],
  );

  return <canvas ref={canvasRef} aria-hidden="true" className={cn("size-full", className)} />;
}
