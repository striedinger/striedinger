"use client";

import { useEffect, useRef } from "react";

interface CompareCanvasProps {
  className?: string;
  image: ImageData;
  label: string;
  /** The canvas's CSS width, such as `150%` when zoomed in. */
  width: string;
}

/** Draws image data at its own size; CSS scales it to fit. */
export function CompareCanvas({ className, image, label, width }: CompareCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(
    function drawImage() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.putImageData(image, 0, 0);
    },
    [image],
  );

  return (
    <canvas ref={canvasRef} role="img" aria-label={label} className={className} style={{ width }} />
  );
}
