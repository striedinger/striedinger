"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, type CSSProperties } from "react";

import type { DrawingCanvas } from "./drawing-canvas";

import { hasText } from "../../../../../../lib/values";

interface CanvasLayerProps {
  readonly className?: string;
  readonly label?: string;
  readonly pixelated?: boolean;
  readonly source: DrawingCanvas | ImageData;
  readonly style?: CSSProperties | undefined;
}

export function CanvasLayer<Props extends CanvasLayerProps>({
  className,
  label,
  pixelated = false,
  source,
  style,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawSource() {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      canvas.width = source.width;
      canvas.height = source.height;
      if (source instanceof ImageData) context.putImageData(source, 0, 0);
      else context.drawImage(source, 0, 0);
    },
    [source],
  );

  return (
    <canvas
      ref={canvasRef}
      role={hasText(label) ? "img" : undefined}
      aria-label={label}
      aria-hidden={hasText(label) ? undefined : true}
      style={style}
      className={cn(
        "absolute inset-0 size-full",
        pixelated && "[image-rendering:pixelated]",
        className,
      )}
    />
  );
}
